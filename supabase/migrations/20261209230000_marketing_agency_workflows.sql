alter table public.customers
  add column if not exists company_name text,
  add column if not exists website text,
  add column if not exists account_status text not null default 'active',
  add column if not exists notes text;

alter table public.customers
  drop constraint if exists customers_company_name_length_check,
  add constraint customers_company_name_length_check
    check (company_name is null or length(company_name) <= 120),
  drop constraint if exists customers_website_length_check,
  add constraint customers_website_length_check
    check (website is null or length(website) <= 254),
  drop constraint if exists customers_account_status_check,
  add constraint customers_account_status_check
    check (account_status in ('lead', 'active', 'paused', 'archived')),
  drop constraint if exists customers_notes_length_check,
  add constraint customers_notes_length_check
    check (notes is null or length(notes) <= 1000);

grant insert (company_name, website, account_status, notes)
  on table public.customers
  to authenticated;
grant update (company_name, website, account_status, notes)
  on table public.customers
  to authenticated;

create type public.campaign_status as enum (
  'planning',
  'active',
  'paused',
  'completed',
  'cancelled'
);

create sequence public.campaign_number_seq start with 100001;

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_number text not null unique
    default ('CMP-' || nextval('public.campaign_number_seq')::text),
  customer_id uuid not null,
  client_name text not null,
  name text not null check (length(trim(name)) between 2 and 140),
  objective text check (objective is null or length(objective) <= 500),
  channels text[] not null default '{}',
  budget numeric(12, 2) not null default 0 check (budget >= 0),
  spent numeric(12, 2) not null default 0
    check (spent >= 0 and spent <= budget),
  lead_id uuid references public.profiles (id) on delete set null,
  start_date date not null,
  deadline date not null check (deadline >= start_date),
  status public.campaign_status not null default 'planning',
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaigns_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete no action,
  constraint campaigns_business_id_id_key unique (business_id, id)
);

create index campaigns_business_deadline_idx
  on public.campaigns (business_id, deadline asc, created_at desc);

create index campaigns_business_status_idx
  on public.campaigns (business_id, status, deadline);

create trigger set_campaigns_updated_at
before update on public.campaigns
for each row execute function public.set_updated_at();

alter table public.campaigns enable row level security;

create policy "Business members can view their campaigns"
on public.campaigns
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.campaigns from anon, authenticated;
grant select on table public.campaigns to authenticated;
revoke all on sequence public.campaign_number_seq from public, anon, authenticated;

create table public.campaign_tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 160),
  description text check (description is null or length(description) <= 1000),
  channel text check (channel is null or length(channel) <= 60),
  assigned_to uuid references public.profiles (id) on delete set null,
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'todo',
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_tasks_business_campaign_fkey
    foreign key (business_id, campaign_id)
    references public.campaigns (business_id, id)
    on delete cascade
);

create index campaign_tasks_business_campaign_idx
  on public.campaign_tasks (business_id, campaign_id, status);

create index campaign_tasks_business_assigned_idx
  on public.campaign_tasks (business_id, assigned_to, status, due_date);

create trigger set_campaign_tasks_updated_at
before update on public.campaign_tasks
for each row execute function public.set_updated_at();

alter table public.campaign_tasks enable row level security;

create policy "Business members can view their campaign tasks"
on public.campaign_tasks
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can delete campaign tasks"
on public.campaign_tasks
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.campaign_tasks from anon, authenticated;
grant select, delete on table public.campaign_tasks to authenticated;

create or replace function public.save_campaign(
  p_business_id uuid,
  p_campaign_id uuid,
  p_customer_id uuid,
  p_name text,
  p_objective text,
  p_channels text[],
  p_budget numeric,
  p_spent numeric,
  p_lead_id uuid,
  p_start_date date,
  p_deadline date,
  p_status public.campaign_status,
  p_notes text
)
returns public.campaigns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers%rowtype;
  v_campaign public.campaigns%rowtype;
  v_name text := trim(coalesce(p_name, ''));
  v_objective text := nullif(trim(coalesce(p_objective, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage campaigns.'
      using errcode = '42501';
  end if;

  if char_length(v_name) not between 2 and 140 then
    raise exception 'Campaign name must be between 2 and 140 characters.'
      using errcode = '22023';
  end if;

  if p_start_date is null or p_deadline is null or p_deadline < p_start_date then
    raise exception 'Deadline must be on or after the start date.'
      using errcode = '22023';
  end if;

  if p_budget is null or p_budget < 0 or p_budget <> round(p_budget, 2)
    or p_spent is null or p_spent < 0 or p_spent <> round(p_spent, 2)
  then
    raise exception 'Enter valid budget and spend amounts with up to 2 decimals.'
      using errcode = '22023';
  end if;

  if p_spent > p_budget then
    raise exception 'Amount spent cannot exceed the campaign budget.'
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
    raise exception 'Campaign lead must belong to this workspace.'
      using errcode = '22023';
  end if;

  if p_campaign_id is null then
    insert into public.campaigns (
      business_id,
      customer_id,
      client_name,
      name,
      objective,
      channels,
      budget,
      spent,
      lead_id,
      start_date,
      deadline,
      status,
      notes
    )
    values (
      p_business_id,
      v_customer.id,
      coalesce(nullif(trim(v_customer.company_name), ''), v_customer.name),
      v_name,
      v_objective,
      coalesce(p_channels, '{}'),
      p_budget,
      p_spent,
      p_lead_id,
      p_start_date,
      p_deadline,
      coalesce(p_status, 'planning'),
      v_notes
    )
    returning * into v_campaign;
  else
    update public.campaigns
    set
      customer_id = v_customer.id,
      client_name = coalesce(nullif(trim(v_customer.company_name), ''), v_customer.name),
      name = v_name,
      objective = v_objective,
      channels = coalesce(p_channels, '{}'),
      budget = p_budget,
      spent = p_spent,
      lead_id = p_lead_id,
      start_date = p_start_date,
      deadline = p_deadline,
      status = coalesce(p_status, status),
      notes = v_notes
    where id = p_campaign_id
      and business_id = p_business_id
    returning * into v_campaign;

    if not found then
      raise exception 'Campaign not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_campaign;
end;
$$;

create or replace function public.save_campaign_task(
  p_business_id uuid,
  p_task_id uuid,
  p_campaign_id uuid,
  p_title text,
  p_description text,
  p_channel text,
  p_assigned_to uuid,
  p_priority public.task_priority,
  p_status public.task_status,
  p_due_date date
)
returns public.campaign_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.campaign_tasks%rowtype;
  v_title text := trim(coalesce(p_title, ''));
  v_description text := nullif(trim(coalesce(p_description, '')), '');
  v_channel text := nullif(trim(coalesce(p_channel, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage campaign tasks.'
      using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 160 then
    raise exception 'Task title must be between 2 and 160 characters.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.campaigns as campaign
    where campaign.id = p_campaign_id
      and campaign.business_id = p_business_id
  ) then
    raise exception 'Choose a campaign in this business.'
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
    insert into public.campaign_tasks (
      business_id,
      campaign_id,
      title,
      description,
      channel,
      assigned_to,
      priority,
      status,
      due_date
    )
    values (
      p_business_id,
      p_campaign_id,
      v_title,
      v_description,
      v_channel,
      p_assigned_to,
      coalesce(p_priority, 'medium'),
      coalesce(p_status, 'todo'),
      p_due_date
    )
    returning * into v_task;
  else
    update public.campaign_tasks
    set
      campaign_id = p_campaign_id,
      title = v_title,
      description = v_description,
      channel = v_channel,
      assigned_to = p_assigned_to,
      priority = coalesce(p_priority, priority),
      status = coalesce(p_status, status),
      due_date = p_due_date
    where id = p_task_id
      and business_id = p_business_id
    returning * into v_task;

    if not found then
      raise exception 'Campaign task not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_task;
end;
$$;

create or replace function public.update_campaign_task_status(
  p_business_id uuid,
  p_task_id uuid,
  p_status public.task_status
)
returns public.campaign_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_task public.campaign_tasks%rowtype;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  select *
  into v_task
  from public.campaign_tasks
  where id = p_task_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Campaign task not found.' using errcode = 'P0002';
  end if;

  if not public.is_business_admin(p_business_id)
    and v_task.assigned_to is distinct from v_user_id
  then
    raise exception 'You can only update the status of tasks assigned to you.'
      using errcode = '42501';
  end if;

  update public.campaign_tasks
  set status = p_status
  where id = p_task_id
    and business_id = p_business_id
  returning * into v_task;

  return v_task;
end;
$$;

create or replace function public.get_agency_dashboard_overview(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := current_date;
  v_result jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'totalClients', (
      select count(*)::integer
      from public.customers as customer
      where customer.business_id = p_business_id
    ),
    'activeClients', (
      select count(*)::integer
      from public.customers as customer
      where customer.business_id = p_business_id
        and customer.account_status = 'active'
    ),
    'totalCampaigns', (
      select count(*)::integer
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
    ),
    'ongoingCampaigns', (
      select count(*)::integer
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.status = 'active'
    ),
    'planningCampaigns', (
      select count(*)::integer
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.status = 'planning'
    ),
    'completedCampaigns', (
      select count(*)::integer
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.status = 'completed'
    ),
    'delayedCampaigns', (
      select count(*)::integer
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.status in ('planning', 'active', 'paused')
        and campaign.deadline < v_today
    ),
    'totalBudget', (
      select coalesce(sum(campaign.budget), 0)
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.status <> 'cancelled'
    ),
    'totalSpent', (
      select coalesce(sum(campaign.spent), 0)
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.status <> 'cancelled'
    ),
    'pendingTasks', (
      select count(*)::integer
      from public.campaign_tasks as task
      where task.business_id = p_business_id
        and task.status <> 'done'
    ),
    'overdueTasks', (
      select count(*)::integer
      from public.campaign_tasks as task
      where task.business_id = p_business_id
        and task.status <> 'done'
        and task.due_date is not null
        and task.due_date < v_today
    ),
    'upcomingDeadlines', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', item.id,
            'campaignNumber', item.campaign_number,
            'name', item.name,
            'clientName', item.client_name,
            'deadline', item.deadline,
            'status', item.status::text,
            'budget', item.budget,
            'spent', item.spent,
            'leadName', item.lead_name,
            'totalTasks', item.total_tasks,
            'doneTasks', item.done_tasks
          )
          order by item.deadline asc
        )
        from (
          select
            campaign.id,
            campaign.campaign_number,
            campaign.name,
            campaign.client_name,
            campaign.deadline,
            campaign.status,
            campaign.budget,
            campaign.spent,
            profile.full_name as lead_name,
            (
              select count(*)::integer
              from public.campaign_tasks as t
              where t.business_id = campaign.business_id
                and t.campaign_id = campaign.id
            ) as total_tasks,
            (
              select count(*)::integer
              from public.campaign_tasks as t
              where t.business_id = campaign.business_id
                and t.campaign_id = campaign.id
                and t.status = 'done'
            ) as done_tasks
          from public.campaigns as campaign
          left join public.profiles as profile
            on profile.id = campaign.lead_id
          where campaign.business_id = p_business_id
            and campaign.status in ('planning', 'active', 'paused')
          order by campaign.deadline asc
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
          from public.campaign_tasks as task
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

create or replace function public.get_agency_assistant_context(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_overview jsonb;
  v_campaigns jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  v_overview := public.get_agency_dashboard_overview(p_business_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'campaignNumber', item.campaign_number,
        'name', item.name,
        'client', item.client_name,
        'channels', item.channels,
        'status', item.status::text,
        'startDate', item.start_date,
        'deadline', item.deadline,
        'budget', item.budget,
        'spent', item.spent
      )
      order by item.deadline asc
    ),
    '[]'::jsonb
  )
  into v_campaigns
  from (
    select
      campaign.campaign_number,
      campaign.name,
      campaign.client_name,
      campaign.channels,
      campaign.status,
      campaign.start_date,
      campaign.deadline,
      campaign.budget,
      campaign.spent
    from public.campaigns as campaign
    where campaign.business_id = p_business_id
    order by campaign.deadline asc
    limit 12
  ) as item;

  return jsonb_build_object(
    'asOfDate', current_date,
    'agencyOverview', v_overview,
    'campaigns', v_campaigns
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

  delete from public.campaign_tasks where business_id = p_business_id;
  delete from public.campaigns where business_id = p_business_id;
  delete from public.time_entries where business_id = p_business_id;
  delete from public.engagement_invoices where business_id = p_business_id;
  delete from public.engagement_tasks where business_id = p_business_id;
  delete from public.engagements where business_id = p_business_id;
  delete from public.appointments where business_id = p_business_id;
  delete from public.services where business_id = p_business_id;
  delete from public.order_items where business_id = p_business_id;
  delete from public.orders where business_id = p_business_id;
  delete from public.businesses where id = p_business_id;

  if not found then
    raise exception 'Workspace not found.'
      using errcode = 'P0002';
  end if;

  return true;
end;
$$;

revoke all on function public.save_campaign(uuid, uuid, uuid, text, text, text[], numeric, numeric, uuid, date, date, public.campaign_status, text)
  from public, anon, authenticated;
revoke all on function public.save_campaign_task(uuid, uuid, uuid, text, text, text, uuid, public.task_priority, public.task_status, date)
  from public, anon, authenticated;
revoke all on function public.update_campaign_task_status(uuid, uuid, public.task_status)
  from public, anon, authenticated;
revoke all on function public.get_agency_dashboard_overview(uuid)
  from public, anon, authenticated;
revoke all on function public.get_agency_assistant_context(uuid)
  from public, anon, authenticated;

grant execute on function public.save_campaign(uuid, uuid, uuid, text, text, text[], numeric, numeric, uuid, date, date, public.campaign_status, text)
  to authenticated;
grant execute on function public.save_campaign_task(uuid, uuid, uuid, text, text, text, uuid, public.task_priority, public.task_status, date)
  to authenticated;
grant execute on function public.update_campaign_task_status(uuid, uuid, public.task_status)
  to authenticated;
grant execute on function public.get_agency_dashboard_overview(uuid)
  to authenticated;
grant execute on function public.get_agency_assistant_context(uuid)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('campaigns', false, array['customers']),
  ('campaign-tasks', false, array['campaigns'])
on conflict (module_key) do nothing;

update public.industry_templates
set
  name = 'Marketing & Creative Agencies',
  description = 'For marketing, branding, social media, and creative agencies. Includes agency client management, campaign planning, campaign tasks, and AI Command Center.'
where industry_key = 'marketing_agency';

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('marketing_agency', 'campaigns', true, true),
  ('marketing_agency', 'campaign-tasks', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, template_module.module_key
from public.businesses as business
join public.industry_template_modules as template_module
  on template_module.industry_key = business.industry_key
  and template_module.is_available
  and template_module.enabled_by_default
where business.industry_key = 'marketing_agency'
on conflict (business_id, module_key) do nothing;
