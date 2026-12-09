create type public.engagement_status as enum (
  'upcoming',
  'active',
  'on_hold',
  'completed',
  'cancelled'
);

create type public.task_status as enum (
  'todo',
  'in_progress',
  'review',
  'done'
);

create type public.task_priority as enum (
  'low',
  'medium',
  'high'
);

create sequence public.engagement_number_seq start with 100001;

create table public.engagements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  engagement_number text not null unique
    default ('ENG-' || nextval('public.engagement_number_seq')::text),
  customer_id uuid not null,
  client_name text not null,
  title text not null check (length(trim(title)) between 2 and 140),
  objective text check (objective is null or length(objective) <= 500),
  description text check (description is null or length(description) <= 2000),
  lead_id uuid references public.profiles (id) on delete set null,
  start_date date not null,
  deadline date not null check (deadline >= start_date),
  status public.engagement_status not null default 'upcoming',
  fee_amount numeric(12, 2) not null default 0 check (fee_amount >= 0),
  amount_paid numeric(12, 2) not null default 0
    check (amount_paid >= 0 and amount_paid <= fee_amount),
  payment_status public.payment_status not null default 'unpaid',
  invoice_number text check (invoice_number is null or length(invoice_number) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint engagements_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete no action,
  constraint engagements_business_id_id_key unique (business_id, id)
);

create index engagements_business_deadline_idx
  on public.engagements (business_id, deadline asc, created_at desc);

create index engagements_business_status_idx
  on public.engagements (business_id, status, deadline);

create trigger set_engagements_updated_at
before update on public.engagements
for each row execute function public.set_updated_at();

alter table public.engagements enable row level security;

create policy "Business members can view their engagements"
on public.engagements
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.engagements from anon, authenticated;
grant select on table public.engagements to authenticated;
revoke all on sequence public.engagement_number_seq from public, anon, authenticated;

create table public.engagement_tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  engagement_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 160),
  description text check (description is null or length(description) <= 1000),
  assigned_to uuid references public.profiles (id) on delete set null,
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'todo',
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint engagement_tasks_business_engagement_fkey
    foreign key (business_id, engagement_id)
    references public.engagements (business_id, id)
    on delete cascade
);

create index engagement_tasks_business_engagement_idx
  on public.engagement_tasks (business_id, engagement_id, status);

create index engagement_tasks_business_assigned_idx
  on public.engagement_tasks (business_id, assigned_to, status, due_date);

create trigger set_engagement_tasks_updated_at
before update on public.engagement_tasks
for each row execute function public.set_updated_at();

alter table public.engagement_tasks enable row level security;

create policy "Business members can view their engagement tasks"
on public.engagement_tasks
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can delete engagement tasks"
on public.engagement_tasks
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.engagement_tasks from anon, authenticated;
grant select, delete on table public.engagement_tasks to authenticated;

create or replace function public.save_engagement(
  p_business_id uuid,
  p_engagement_id uuid,
  p_customer_id uuid,
  p_title text,
  p_objective text,
  p_description text,
  p_lead_id uuid,
  p_start_date date,
  p_deadline date,
  p_status public.engagement_status,
  p_fee_amount numeric,
  p_amount_paid numeric,
  p_invoice_number text
)
returns public.engagements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers%rowtype;
  v_existing public.engagements%rowtype;
  v_engagement public.engagements%rowtype;
  v_payment_status public.payment_status;
  v_title text := trim(coalesce(p_title, ''));
  v_objective text := nullif(trim(coalesce(p_objective, '')), '');
  v_description text := nullif(trim(coalesce(p_description, '')), '');
  v_invoice text := nullif(trim(coalesce(p_invoice_number, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage engagements.'
      using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 140 then
    raise exception 'Engagement title must be between 2 and 140 characters.'
      using errcode = '22023';
  end if;

  if p_start_date is null or p_deadline is null or p_deadline < p_start_date then
    raise exception 'Deadline must be on or after the start date.'
      using errcode = '22023';
  end if;

  if p_fee_amount is null or p_fee_amount < 0 or p_fee_amount <> round(p_fee_amount, 2)
    or p_amount_paid is null or p_amount_paid < 0 or p_amount_paid <> round(p_amount_paid, 2)
  then
    raise exception 'Enter valid fee and payment amounts with up to 2 decimals.'
      using errcode = '22023';
  end if;

  if p_amount_paid > p_fee_amount then
    raise exception 'Amount paid cannot exceed the engagement fee.'
      using errcode = '22023';
  end if;

  select *
  into v_customer
  from public.customers as customer
  where customer.id = p_customer_id
    and customer.business_id = p_business_id;

  if not found then
    raise exception 'Choose a client in this business.'
      using errcode = '22023';
  end if;

  if p_lead_id is not null and not exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = p_lead_id
  ) then
    raise exception 'Project lead must belong to this workspace.'
      using errcode = '22023';
  end if;

  if p_fee_amount = 0 or p_amount_paid = p_fee_amount then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  if p_engagement_id is null then
    insert into public.engagements (
      business_id,
      customer_id,
      client_name,
      title,
      objective,
      description,
      lead_id,
      start_date,
      deadline,
      status,
      fee_amount,
      amount_paid,
      payment_status,
      invoice_number
    )
    values (
      p_business_id,
      v_customer.id,
      v_customer.name,
      v_title,
      v_objective,
      v_description,
      p_lead_id,
      p_start_date,
      p_deadline,
      coalesce(p_status, 'upcoming'),
      p_fee_amount,
      p_amount_paid,
      v_payment_status,
      v_invoice
    )
    returning * into v_engagement;
  else
    select *
    into v_existing
    from public.engagements as existing_engagement
    where existing_engagement.id = p_engagement_id
      and existing_engagement.business_id = p_business_id
    for update;

    if not found then
      raise exception 'Engagement not found.' using errcode = 'P0002';
    end if;

    update public.engagements
    set
      customer_id = v_customer.id,
      client_name = v_customer.name,
      title = v_title,
      objective = v_objective,
      description = v_description,
      lead_id = p_lead_id,
      start_date = p_start_date,
      deadline = p_deadline,
      status = coalesce(p_status, v_existing.status),
      fee_amount = p_fee_amount,
      amount_paid = p_amount_paid,
      payment_status = v_payment_status,
      invoice_number = v_invoice
    where id = p_engagement_id
      and business_id = p_business_id
    returning * into v_engagement;
  end if;

  return v_engagement;
end;
$$;

create or replace function public.update_engagement_billing(
  p_business_id uuid,
  p_engagement_id uuid,
  p_status public.engagement_status,
  p_amount_paid numeric,
  p_invoice_number text
)
returns public.engagements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.engagements%rowtype;
  v_engagement public.engagements%rowtype;
  v_payment_status public.payment_status;
  v_invoice text := nullif(trim(coalesce(p_invoice_number, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage engagements.'
      using errcode = '42501';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 or p_amount_paid <> round(p_amount_paid, 2) then
    raise exception 'Enter a valid amount paid with up to 2 decimals.'
      using errcode = '22023';
  end if;

  select *
  into v_existing
  from public.engagements as existing_engagement
  where existing_engagement.id = p_engagement_id
    and existing_engagement.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Engagement not found.' using errcode = 'P0002';
  end if;

  if p_amount_paid > v_existing.fee_amount then
    raise exception 'Amount paid cannot exceed the engagement fee.'
      using errcode = '22023';
  end if;

  if v_existing.fee_amount = 0 or p_amount_paid = v_existing.fee_amount then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  update public.engagements
  set
    status = coalesce(p_status, v_existing.status),
    amount_paid = p_amount_paid,
    payment_status = v_payment_status,
    invoice_number = v_invoice
  where id = p_engagement_id
    and business_id = p_business_id
  returning * into v_engagement;

  return v_engagement;
end;
$$;

create or replace function public.save_engagement_task(
  p_business_id uuid,
  p_task_id uuid,
  p_engagement_id uuid,
  p_title text,
  p_description text,
  p_assigned_to uuid,
  p_priority public.task_priority,
  p_status public.task_status,
  p_due_date date
)
returns public.engagement_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.engagement_tasks%rowtype;
  v_title text := trim(coalesce(p_title, ''));
  v_description text := nullif(trim(coalesce(p_description, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage tasks.'
      using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 160 then
    raise exception 'Task title must be between 2 and 160 characters.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.engagements as engagement
    where engagement.id = p_engagement_id
      and engagement.business_id = p_business_id
  ) then
    raise exception 'Choose an engagement in this business.'
      using errcode = '22023';
  end if;

  if p_assigned_to is not null and not exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = p_assigned_to
  ) then
    raise exception 'Assigned team member must belong to this workspace.'
      using errcode = '22023';
  end if;

  if p_task_id is null then
    insert into public.engagement_tasks (
      business_id,
      engagement_id,
      title,
      description,
      assigned_to,
      priority,
      status,
      due_date
    )
    values (
      p_business_id,
      p_engagement_id,
      v_title,
      v_description,
      p_assigned_to,
      coalesce(p_priority, 'medium'),
      coalesce(p_status, 'todo'),
      p_due_date
    )
    returning * into v_task;
  else
    update public.engagement_tasks
    set
      engagement_id = p_engagement_id,
      title = v_title,
      description = v_description,
      assigned_to = p_assigned_to,
      priority = coalesce(p_priority, status::text::public.task_priority),
      status = coalesce(p_status, status),
      due_date = p_due_date
    where id = p_task_id
      and business_id = p_business_id
    returning * into v_task;

    if not found then
      raise exception 'Task not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_task;
end;
$$;

create or replace function public.get_consulting_dashboard_overview(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month_start date := date_trunc('month', current_date)::date;
  v_today date := current_date;
  v_result jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'totalEngagements', (
      select count(*)::integer
      from public.engagements as engagement
      where engagement.business_id = p_business_id
    ),
    'activeEngagements', (
      select count(*)::integer
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status = 'active'
    ),
    'upcomingEngagements', (
      select count(*)::integer
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status = 'upcoming'
    ),
    'delayedEngagements', (
      select count(*)::integer
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status in ('upcoming', 'active', 'on_hold')
        and engagement.deadline < v_today
    ),
    'completedEngagements', (
      select count(*)::integer
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status = 'completed'
    ),
    'openTasks', (
      select count(*)::integer
      from public.engagement_tasks as task
      where task.business_id = p_business_id
        and task.status <> 'done'
    ),
    'overdueTasks', (
      select count(*)::integer
      from public.engagement_tasks as task
      where task.business_id = p_business_id
        and task.status <> 'done'
        and task.due_date is not null
        and task.due_date < v_today
    ),
    'totalContractedRevenue', (
      select coalesce(sum(engagement.fee_amount), 0)
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status <> 'cancelled'
    ),
    'totalCollectedRevenue', (
      select coalesce(sum(engagement.amount_paid), 0)
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status <> 'cancelled'
    ),
    'outstandingReceivables', (
      select coalesce(sum(engagement.fee_amount - engagement.amount_paid), 0)
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.status <> 'cancelled'
    ),
    'revenueTrend', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'month', to_char(monthly.month_start, 'YYYY-MM'),
            'revenue', monthly.revenue,
            'orderCount', monthly.engagement_count
          )
          order by monthly.month_start
        )
        from (
          select
            generated.month_start::date as month_start,
            coalesce(sum(engagement.amount_paid), 0) as revenue,
            count(engagement.id)::integer as engagement_count
          from generate_series(
            v_month_start::timestamp - interval '5 months',
            v_month_start::timestamp,
            interval '1 month'
          ) as generated(month_start)
          left join public.engagements as engagement
            on engagement.business_id = p_business_id
            and engagement.status <> 'cancelled'
            and engagement.start_date >= generated.month_start::date
            and engagement.start_date < (generated.month_start + interval '1 month')::date
          group by generated.month_start
        ) as monthly
      ),
      '[]'::jsonb
    ),
    'upcomingDeadlines', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', item.id,
            'engagementNumber', item.engagement_number,
            'title', item.title,
            'clientName', item.client_name,
            'deadline', item.deadline,
            'status', item.status::text,
            'leadName', item.lead_name,
            'totalTasks', item.total_tasks,
            'doneTasks', item.done_tasks
          )
          order by item.deadline asc
        )
        from (
          select
            engagement.id,
            engagement.engagement_number,
            engagement.title,
            engagement.client_name,
            engagement.deadline,
            engagement.status,
            profile.full_name as lead_name,
            (
              select count(*)::integer
              from public.engagement_tasks as t
              where t.business_id = engagement.business_id
                and t.engagement_id = engagement.id
            ) as total_tasks,
            (
              select count(*)::integer
              from public.engagement_tasks as t
              where t.business_id = engagement.business_id
                and t.engagement_id = engagement.id
                and t.status = 'done'
            ) as done_tasks
          from public.engagements as engagement
          left join public.profiles as profile
            on profile.id = engagement.lead_id
          where engagement.business_id = p_business_id
            and engagement.status in ('upcoming', 'active', 'on_hold')
          order by engagement.deadline asc
          limit 6
        ) as item
      ),
      '[]'::jsonb
    ),
    'teamWorkload', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'name', workload.staff_name,
            'openTasks', workload.open_tasks,
            'doneTasks', workload.done_tasks
          )
          order by workload.open_tasks desc, workload.staff_name asc
        )
        from (
          select
            coalesce(profile.full_name, 'Unassigned') as staff_name,
            count(*) filter (where task.status <> 'done')::integer as open_tasks,
            count(*) filter (where task.status = 'done')::integer as done_tasks
          from public.engagement_tasks as task
          left join public.profiles as profile
            on profile.id = task.assigned_to
          where task.business_id = p_business_id
          group by coalesce(profile.full_name, 'Unassigned')
        ) as workload
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end;
$$;

create or replace function public.get_consulting_assistant_context(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_overview jsonb;
  v_recent_engagements jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  v_overview := public.get_consulting_dashboard_overview(p_business_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'engagementNumber', item.engagement_number,
        'title', item.title,
        'client', item.client_name,
        'status', item.status::text,
        'startDate', item.start_date,
        'deadline', item.deadline,
        'feeAmount', item.fee_amount,
        'amountPaid', item.amount_paid,
        'paymentStatus', item.payment_status::text
      )
      order by item.deadline asc
    ),
    '[]'::jsonb
  )
  into v_recent_engagements
  from (
    select
      engagement.engagement_number,
      engagement.title,
      engagement.client_name,
      engagement.status,
      engagement.start_date,
      engagement.deadline,
      engagement.fee_amount,
      engagement.amount_paid,
      engagement.payment_status
    from public.engagements as engagement
    where engagement.business_id = p_business_id
    order by engagement.deadline asc
    limit 12
  ) as item;

  return jsonb_build_object(
    'asOfDate', current_date,
    'consultingOverview', v_overview,
    'engagements', v_recent_engagements
  );
end;
$$;

create or replace function public.delete_business(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only the business owner can delete this workspace.'
      using errcode = '42501';
  end if;

  delete from public.engagement_tasks
  where business_id = p_business_id;

  delete from public.engagements
  where business_id = p_business_id;

  delete from public.appointments
  where business_id = p_business_id;

  delete from public.services
  where business_id = p_business_id;

  delete from public.order_items
  where business_id = p_business_id;

  delete from public.orders
  where business_id = p_business_id;

  delete from public.businesses
  where id = p_business_id;

  if not found then
    raise exception 'Workspace not found.'
      using errcode = 'P0002';
  end if;

  return true;
end;
$$;

revoke all on function public.save_engagement(uuid, uuid, uuid, text, text, text, uuid, date, date, public.engagement_status, numeric, numeric, text)
  from public, anon, authenticated;
revoke all on function public.update_engagement_billing(uuid, uuid, public.engagement_status, numeric, text)
  from public, anon, authenticated;
revoke all on function public.save_engagement_task(uuid, uuid, uuid, text, text, uuid, public.task_priority, public.task_status, date)
  from public, anon, authenticated;
revoke all on function public.get_consulting_dashboard_overview(uuid)
  from public, anon, authenticated;
revoke all on function public.get_consulting_assistant_context(uuid)
  from public, anon, authenticated;

grant execute on function public.save_engagement(uuid, uuid, uuid, text, text, text, uuid, date, date, public.engagement_status, numeric, numeric, text)
  to authenticated;
grant execute on function public.update_engagement_billing(uuid, uuid, public.engagement_status, numeric, text)
  to authenticated;
grant execute on function public.save_engagement_task(uuid, uuid, uuid, text, text, uuid, public.task_priority, public.task_status, date)
  to authenticated;
grant execute on function public.get_consulting_dashboard_overview(uuid)
  to authenticated;
grant execute on function public.get_consulting_assistant_context(uuid)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('engagements', false, array['customers']),
  ('tasks', false, array['engagements'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('consulting', 'engagements', true, true),
  ('consulting', 'tasks', true, true),
  ('consulting', 'insights', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

update public.industry_templates
set description =
  'For consulting firms, advisory practices, and independent consultants. Includes client management, projects & engagements, task deliverables, billing, insights, and AI Command Center.'
where industry_key = 'consulting';

insert into public.business_modules (business_id, module_key)
select business.id, template_module.module_key
from public.businesses as business
join public.industry_template_modules as template_module
  on template_module.industry_key = business.industry_key
  and template_module.is_available
  and template_module.enabled_by_default
where business.industry_key = 'consulting'
on conflict (business_id, module_key) do nothing;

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
      'consultant_workload'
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
      'review_tasks'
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
      'review_tasks'
    )
  );

create or replace function public.generate_consulting_insights(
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
  v_unpaid_count integer := 0;
  v_unpaid_amount numeric(14, 2) := 0;
  v_inactive_clients integer := 0;
  v_top_consultant record;
  v_unassigned_tasks integer := 0;
begin
  select count(*)::integer
  into v_delayed_count
  from public.engagements as engagement
  where engagement.business_id = p_business_id
    and engagement.status in ('upcoming', 'active', 'on_hold')
    and engagement.deadline < current_date;

  if v_delayed_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'delayed_engagements',
      'high',
      format('%s client engagement(s) are past deadline', v_delayed_count),
      format(
        '%s active or upcoming consulting engagements have passed their target deadline as of %s.',
        v_delayed_count,
        current_date
      ),
      jsonb_build_object(
        'delayedEngagements', v_delayed_count,
        'asOfDate', current_date
      ),
      'Review overdue engagements, update client timelines, or reassign open deliverables to clear bottlenecks.',
      'review_engagements',
      'Review delayed engagements',
      jsonb_build_object('href', '/dashboard/engagements')
    );
  end if;

  select
    count(*)::integer,
    coalesce(sum(engagement.fee_amount - engagement.amount_paid), 0)
  into v_unpaid_count, v_unpaid_amount
  from public.engagements as engagement
  where engagement.business_id = p_business_id
    and engagement.status in ('active', 'completed')
    and engagement.payment_status <> 'paid'
    and engagement.fee_amount > engagement.amount_paid;

  if v_unpaid_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'overdue_payments',
      'high',
      'Outstanding client fees awaiting collection',
      format(
        '%s active or completed engagements have %s in unpaid or partially paid fees.',
        v_unpaid_count,
        to_char(v_unpaid_amount, 'FM999,999,999,990.00')
      ),
      jsonb_build_object(
        'currency', 'USD',
        'unpaidEngagementCount', v_unpaid_count,
        'outstandingAmount', v_unpaid_amount,
        'asOfDate', current_date
      ),
      'Follow up on pending invoices and record received payments in Engagements.',
      'review_engagements',
      'Review unpaid engagements',
      jsonb_build_object('href', '/dashboard/engagements')
    );
  end if;

  select count(*)::integer
  into v_unassigned_tasks
  from public.engagement_tasks as task
  where task.business_id = p_business_id
    and task.status <> 'done'
    and task.assigned_to is null;

  select
    coalesce(profile.full_name, 'Team member') as staff_name,
    count(task.id)::integer as open_tasks
  into v_top_consultant
  from public.engagement_tasks as task
  join public.profiles as profile
    on profile.id = task.assigned_to
  where task.business_id = p_business_id
    and task.status <> 'done'
  group by profile.id, profile.full_name
  order by count(task.id) desc, profile.full_name asc
  limit 1;

  if v_unassigned_tasks > 0 or found then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'consultant_workload',
      case when v_unassigned_tasks > 0 then 'medium' else 'positive' end,
      case when v_unassigned_tasks > 0
        then 'Open deliverables need team assignment'
        else 'Team deliverable workload overview' end,
      case when v_unassigned_tasks > 0
        then format(
          '%s open deliverables have no assigned team member.%s',
          v_unassigned_tasks,
          case when v_top_consultant.staff_name is not null
            then format(' %s currently holds the most open tasks (%s).', v_top_consultant.staff_name, v_top_consultant.open_tasks)
            else '' end
        )
        else format(
          '%s currently has %s open deliverables assigned across active engagements.',
          v_top_consultant.staff_name,
          v_top_consultant.open_tasks
        ) end,
      jsonb_build_object(
        'unassignedTasks', v_unassigned_tasks,
        'topConsultant', v_top_consultant.staff_name,
        'topConsultantOpenTasks', coalesce(v_top_consultant.open_tasks, 0),
        'asOfDate', current_date
      ),
      case when v_unassigned_tasks > 0
        then 'Assign open deliverables to consultants so client deadlines stay on track.'
        else 'Review task distribution across your team to avoid delivery bottlenecks.' end,
      case when v_unassigned_tasks > 0 then 'review_tasks' else 'review_team' end,
      case when v_unassigned_tasks > 0 then 'Assign open tasks' else 'Review team workload' end,
      jsonb_build_object('href', case when v_unassigned_tasks > 0 then '/dashboard/tasks' else '/dashboard/team' end)
    );
  end if;

  select count(*)::integer
  into v_inactive_clients
  from public.customers as customer
  where customer.business_id = p_business_id
    and exists (
      select 1
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.customer_id = customer.id
        and engagement.status <> 'cancelled'
    )
    and not exists (
      select 1
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.customer_id = customer.id
        and engagement.status in ('upcoming', 'active', 'on_hold')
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
      'positive',
      'Past clients with no active engagement',
      format(
        '%s previous consulting clients currently have no active or upcoming engagement.',
        v_inactive_clients
      ),
      jsonb_build_object(
        'inactiveClientCount', v_inactive_clients,
        'asOfDate', current_date
      ),
      'Schedule a check-in or propose a follow-on advisory phase with past clients.',
      'review_customers',
      'Review client list',
      jsonb_build_object('href', '/dashboard/customers')
    );
  end if;
end;
$$;

revoke all on function public.generate_consulting_insights(uuid, uuid)
  from public, anon, authenticated;

alter function public.generate_business_insight_report(uuid, date)
  rename to generate_core_business_insight_report;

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
  v_report_id uuid;
  v_result jsonb;
begin
  select (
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
  into v_is_consulting;

  if not v_is_consulting then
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

  perform public.generate_consulting_insights(p_business_id, v_report_id);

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
