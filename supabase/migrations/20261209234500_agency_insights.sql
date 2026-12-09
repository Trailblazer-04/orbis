alter table public.business_insights
  drop constraint if exists business_insights_kind_check,
  add constraint business_insights_kind_check check (
    kind in (
      'low_stock',
      'sales_decline',
      'sales_growth',
      'best_seller',
      'inactive_customers',
      'high_cancellation_rate',
      'top_service',
      'low_demand_service',
      'booking_trend_decline',
      'booking_trend_growth',
      'staff_workload',
      'delayed_engagements',
      'overdue_payments',
      'consulting_revenue_growth',
      'consulting_revenue_decline',
      'consultant_workload',
      'delayed_campaigns',
      'campaign_at_risk',
      'campaign_budget_alert',
      'overdue_campaign_tasks'
    )
  );

alter table public.business_insights
  drop constraint if exists business_insights_action_type_check,
  add constraint business_insights_action_type_check check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers',
      'review_appointments',
      'review_services',
      'review_team',
      'review_engagements',
      'review_tasks',
      'review_campaigns',
      'review_campaign_tasks'
    )
  );

alter table public.business_insight_actions
  drop constraint if exists business_insight_actions_action_type_check,
  add constraint business_insight_actions_action_type_check check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers',
      'review_appointments',
      'review_services',
      'review_team',
      'review_engagements',
      'review_tasks',
      'review_campaigns',
      'review_campaign_tasks'
    )
  );

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('marketing_agency', 'insights', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'insights'
from public.businesses as business
where business.industry_key = 'marketing_agency'
on conflict (business_id, module_key) do nothing;

create or replace function public.generate_agency_insights(
  p_business_id uuid,
  p_report_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delayed_count integer := 0;
  v_top_delayed record;
  v_at_risk record;
  v_budget_alert record;
  v_budget_pct numeric(6, 1);
  v_overdue_tasks integer := 0;
  v_unassigned_tasks integer := 0;
  v_inactive_clients integer := 0;
begin
  select count(*)::integer
  into v_delayed_count
  from public.campaigns as campaign
  where campaign.business_id = p_business_id
    and campaign.status in ('planning', 'active', 'paused')
    and campaign.deadline < current_date;

  if v_delayed_count > 0 then
    select campaign.name, campaign.client_name, campaign.deadline
    into v_top_delayed
    from public.campaigns as campaign
    where campaign.business_id = p_business_id
      and campaign.status in ('planning', 'active', 'paused')
      and campaign.deadline < current_date
    order by campaign.deadline asc
    limit 1;

    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'delayed_campaigns',
      'high',
      format('%s campaign(s) are behind schedule', v_delayed_count),
      format(
        '%s active or planned campaigns have passed their deadline. Earliest overdue: %s for %s (due %s).',
        v_delayed_count,
        v_top_delayed.name,
        v_top_delayed.client_name,
        v_top_delayed.deadline
      ),
      jsonb_build_object(
        'delayedCampaigns', v_delayed_count,
        'earliestOverdueCampaign', v_top_delayed.name,
        'earliestDeadline', v_top_delayed.deadline,
        'asOfDate', current_date
      ),
      'Review overdue campaigns, align revised launch dates with the client, and clear blocking creative tasks.',
      'review_campaigns',
      'Review delayed campaigns',
      jsonb_build_object('href', '/dashboard/campaigns')
    );
  end if;

  select
    campaign.id,
    campaign.name,
    campaign.client_name,
    campaign.deadline,
    (campaign.deadline - current_date)::integer as days_left,
    count(task.id)::integer as open_tasks
  into v_at_risk
  from public.campaigns as campaign
  join public.campaign_tasks as task
    on task.business_id = campaign.business_id
    and task.campaign_id = campaign.id
    and task.status <> 'done'
  where campaign.business_id = p_business_id
    and campaign.status in ('planning', 'active')
    and campaign.deadline >= current_date
    and campaign.deadline <= current_date + 7
  group by campaign.id, campaign.name, campaign.client_name, campaign.deadline
  order by campaign.deadline asc, count(task.id) desc
  limit 1;

  if found then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'campaign_at_risk',
      'high',
      format('%s has %s open tasks with deadline in %s day(s)', v_at_risk.name, v_at_risk.open_tasks, v_at_risk.days_left),
      format(
        'Campaign "%s" for %s is due on %s, and %s associated tasks are still incomplete.',
        v_at_risk.name,
        v_at_risk.client_name,
        v_at_risk.deadline,
        v_at_risk.open_tasks
      ),
      jsonb_build_object(
        'campaignId', v_at_risk.id,
        'campaignName', v_at_risk.name,
        'deadline', v_at_risk.deadline,
        'daysLeft', v_at_risk.days_left,
        'openTasks', v_at_risk.open_tasks,
        'asOfDate', current_date
      ),
      'Prioritize remaining creative deliverables or reassign tasks across the team to launch on schedule.',
      'review_campaign_tasks',
      'Review at-risk campaign tasks',
      jsonb_build_object('href', '/dashboard/campaign-tasks')
    );
  end if;

  select
    campaign.id,
    campaign.name,
    campaign.client_name,
    campaign.budget,
    campaign.spent,
    round((campaign.spent / campaign.budget) * 100, 1) as spend_pct
  into v_budget_alert
  from public.campaigns as campaign
  where campaign.business_id = p_business_id
    and campaign.status in ('planning', 'active', 'paused')
    and campaign.budget > 0
    and campaign.spent >= (campaign.budget * 0.85)
  order by (campaign.spent / campaign.budget) desc, campaign.deadline asc
  limit 1;

  if found then
    v_budget_pct := v_budget_alert.spend_pct;
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'campaign_budget_alert',
      case when v_budget_pct >= 100 then 'high' else 'medium' end,
      case when v_budget_pct >= 100
        then format('%s has reached 100%% of its budget', v_budget_alert.name)
        else format('%s is approaching its budget limit (%s%% used)', v_budget_alert.name, to_char(v_budget_pct, 'FM990.0')) end,
      format(
        'Campaign "%s" for %s has spent %s of its %s budget (%s%%).',
        v_budget_alert.name,
        v_budget_alert.client_name,
        to_char(v_budget_alert.spent, 'FM999,999,999,990.00'),
        to_char(v_budget_alert.budget, 'FM999,999,999,990.00'),
        to_char(v_budget_pct, 'FM990.0')
      ),
      jsonb_build_object(
        'currency', 'USD',
        'campaignId', v_budget_alert.id,
        'campaignName', v_budget_alert.name,
        'budget', v_budget_alert.budget,
        'spent', v_budget_alert.spent,
        'spendPercent', v_budget_pct,
        'asOfDate', current_date
      ),
      'Pause non-essential ad spend or request a client budget increase before further media/production costs accrue.',
      'review_campaigns',
      'Review campaign budgets',
      jsonb_build_object('href', '/dashboard/campaigns')
    );
  end if;

  select
    count(*) filter (where task.due_date is not null and task.due_date < current_date)::integer,
    count(*) filter (where task.assigned_to is null)::integer
  into v_overdue_tasks, v_unassigned_tasks
  from public.campaign_tasks as task
  where task.business_id = p_business_id
    and task.status <> 'done';

  if v_overdue_tasks > 0 or v_unassigned_tasks > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'overdue_campaign_tasks',
      case when v_overdue_tasks > 0 then 'high' else 'medium' end,
      case when v_overdue_tasks > 0
        then format('%s creative/campaign task(s) are overdue', v_overdue_tasks)
        else format('%s campaign task(s) are unassigned', v_unassigned_tasks) end,
      format(
        'There are %s overdue campaign tasks and %s unassigned open tasks across your agency.',
        v_overdue_tasks,
        v_unassigned_tasks
      ),
      jsonb_build_object(
        'overdueTasks', v_overdue_tasks,
        'unassignedTasks', v_unassigned_tasks,
        'asOfDate', current_date
      ),
      'Reassign unowned tasks and follow up with team members on overdue creative deliverables.',
      'review_campaign_tasks',
      'Review campaign tasks',
      jsonb_build_object('href', '/dashboard/campaign-tasks')
    );
  end if;

  select count(*)::integer
  into v_inactive_clients
  from public.customers as customer
  where customer.business_id = p_business_id
    and customer.account_status <> 'archived'
    and not exists (
      select 1
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.customer_id = customer.id
        and campaign.status in ('planning', 'active')
    )
    and not exists (
      select 1
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.customer_id = customer.id
        and campaign.updated_at >= now() - interval '60 days'
    );

  if v_inactive_clients > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'inactive_customers',
      'medium',
      format('%s client account(s) have no recent campaign activity', v_inactive_clients),
      format(
        '%s non-archived agency clients have no active/planned campaigns and no campaign activity in the last 60 days.',
        v_inactive_clients
      ),
      jsonb_build_object(
        'inactiveClientCount', v_inactive_clients,
        'lookbackDays', 60,
        'asOfDate', current_date
      ),
      'Schedule an account check-in or pitch a new seasonal campaign to re-engage dormant clients.',
      'review_customers',
      'Review agency clients',
      jsonb_build_object('href', '/dashboard/customers')
    );
  end if;
end;
$$;

revoke all on function public.generate_agency_insights(uuid, uuid)
  from public, anon, authenticated;

create or replace function public.generate_business_insight_report(
  p_business_id uuid,
  p_scheduled_for date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_consulting boolean := false;
  v_is_agency boolean := false;
  v_report_id uuid;
  v_result jsonb;
begin
  select
    (
      exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'campaigns'
      )
      and not exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'orders'
      )
    ),
    (
      exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'engagements'
      )
      and not exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'orders'
      )
    )
  into v_is_agency, v_is_consulting;

  if not v_is_agency and not v_is_consulting then
    return public.generate_core_business_insight_report(
      p_business_id,
      p_scheduled_for
    );
  end if;

  if coalesce((select auth.role()), '') = 'service_role' then
    if p_scheduled_for is null
      or p_scheduled_for <> (now() at time zone 'UTC')::date
    then
      raise exception 'Scheduled reports must use the current UTC date.'
        using errcode = '22023';
    end if;
  elsif p_scheduled_for is not null
    or not public.is_business_admin(p_business_id)
  then
    raise exception 'Only business owners and admins can generate insights.'
      using errcode = '42501';
  end if;

  insert into public.business_insight_reports (
    business_id,
    created_by,
    scheduled_for
  )
  values (
    p_business_id,
    (select auth.uid()),
    p_scheduled_for
  )
  returning id into v_report_id;

  if v_is_agency then
    perform public.generate_agency_insights(p_business_id, v_report_id);
  else
    perform public.generate_consulting_insights(p_business_id, v_report_id);
  end if;

  insert into public.business_insight_actions (
    business_id,
    insight_id,
    action_type,
    title,
    reason,
    payload,
    created_by
  )
  select
    insight.business_id,
    insight.id,
    insight.action_type,
    insight.action_title,
    insight.recommendation,
    insight.action_payload,
    (select auth.uid())
  from public.business_insights as insight
  where insight.business_id = p_business_id
    and insight.report_id = v_report_id;

  update public.business_insights as insight
  set priority_rank = ranked.priority_position
  from (
    select
      candidate.id,
      row_number() over (
        order by
          case candidate.priority
            when 'high' then 1
            when 'medium' then 2
            else 3
          end,
          candidate.created_at,
          candidate.id
      )::integer as priority_position
    from public.business_insights as candidate
    where candidate.business_id = p_business_id
      and candidate.report_id = v_report_id
  ) as ranked
  where insight.id = ranked.id;

  update public.business_insight_reports as report
  set
    insight_count = (
      select count(*)::integer
      from public.business_insights as insight
      where insight.business_id = p_business_id
        and insight.report_id = v_report_id
    ),
    priority_order = coalesce(
      (
        select jsonb_agg(insight.id order by insight.priority_rank)
        from public.business_insights as insight
        where insight.business_id = p_business_id
          and insight.report_id = v_report_id
      ),
      '[]'::jsonb
    )
  where report.id = v_report_id;

  select jsonb_build_object(
    'id', report.id,
    'business_id', report.business_id,
    'ai_provider', report.ai_provider,
    'insight_count', report.insight_count,
    'created_at', report.created_at,
    'insights', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', insight.id,
            'kind', insight.kind,
            'priority', insight.priority,
            'priority_rank', insight.priority_rank,
            'title', insight.title,
            'finding', insight.finding,
            'evidence', insight.evidence,
            'recommendation', insight.recommendation,
            'action', jsonb_build_object(
              'id', action.id,
              'action_type', action.action_type,
              'title', action.title,
              'reason', action.reason,
              'payload', action.payload,
              'status', action.status
            )
          )
          order by insight.priority_rank
        )
        from public.business_insights as insight
        join public.business_insight_actions as action
          on action.business_id = insight.business_id
          and action.insight_id = insight.id
        where insight.business_id = report.business_id
          and insight.report_id = report.id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from public.business_insight_reports as report
  where report.id = v_report_id;

  return v_result;
end;
$$;

revoke all on function public.generate_business_insight_report(uuid, date)
  from public, anon, authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to service_role;
