alter table public.engagements
  add column if not exists hourly_rate numeric(12, 2) not null default 0
  check (hourly_rate >= 0);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  engagement_id uuid not null,
  task_id uuid references public.engagement_tasks (id) on delete set null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  description text not null check (length(trim(description)) between 2 and 500),
  started_at timestamptz,
  ended_at timestamptz,
  duration_minutes integer not null default 0
    check (duration_minutes >= 0 and duration_minutes <= 14400),
  entry_date date not null default current_date,
  is_billable boolean not null default true,
  hourly_rate numeric(12, 2) not null default 0 check (hourly_rate >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint time_entries_business_engagement_fkey
    foreign key (business_id, engagement_id)
    references public.engagements (business_id, id)
    on delete cascade
);

create unique index time_entries_active_timer_idx
  on public.time_entries (business_id, user_id)
  where started_at is not null and ended_at is null;

create index time_entries_business_date_idx
  on public.time_entries (business_id, entry_date desc, created_at desc);

create index time_entries_business_user_idx
  on public.time_entries (business_id, user_id, entry_date desc);

create trigger set_time_entries_updated_at
before update on public.time_entries
for each row execute function public.set_updated_at();

alter table public.time_entries enable row level security;

create policy "Members view own time entries and admins view all"
on public.time_entries
for select
to authenticated
using (
  (select public.is_business_member(business_id))
  and (
    user_id = (select auth.uid())
    or (select public.is_business_admin(business_id))
  )
);

revoke all on table public.time_entries from anon, authenticated;
grant select on table public.time_entries to authenticated;

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  task_id uuid not null references public.engagement_tasks (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index task_comments_business_task_idx
  on public.task_comments (business_id, task_id, created_at asc);

alter table public.task_comments enable row level security;

create policy "Business members can view task comments"
on public.task_comments
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.task_comments from anon, authenticated;
grant select on table public.task_comments to authenticated;

create table public.engagement_invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  engagement_id uuid not null,
  invoice_number text not null check (length(trim(invoice_number)) between 2 and 64),
  title text not null check (length(trim(title)) between 2 and 140),
  amount numeric(12, 2) not null check (amount > 0),
  amount_paid numeric(12, 2) not null default 0
    check (amount_paid >= 0 and amount_paid <= amount),
  status public.payment_status not null default 'unpaid',
  issue_date date not null default current_date,
  due_date date not null check (due_date >= issue_date),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint engagement_invoices_business_engagement_fkey
    foreign key (business_id, engagement_id)
    references public.engagements (business_id, id)
    on delete cascade
);

create unique index engagement_invoices_business_number_idx
  on public.engagement_invoices (business_id, lower(invoice_number));

create index engagement_invoices_business_engagement_idx
  on public.engagement_invoices (business_id, engagement_id, due_date asc);

create trigger set_engagement_invoices_updated_at
before update on public.engagement_invoices
for each row execute function public.set_updated_at();

alter table public.engagement_invoices enable row level security;

create policy "Business members can view engagement invoices"
on public.engagement_invoices
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.engagement_invoices from anon, authenticated;
grant select on table public.engagement_invoices to authenticated;

insert into public.engagement_invoices (
  business_id,
  engagement_id,
  invoice_number,
  title,
  amount,
  amount_paid,
  status,
  issue_date,
  due_date
)
select
  engagement.business_id,
  engagement.id,
  coalesce(
    nullif(trim(engagement.invoice_number), ''),
    'INV-' || replace(engagement.engagement_number, 'ENG-', '')
  ),
  engagement.title || ' — Initial Invoice',
  greatest(engagement.fee_amount, engagement.amount_paid, 0.01),
  engagement.amount_paid,
  engagement.payment_status,
  engagement.start_date,
  engagement.deadline
from public.engagements as engagement
where (
  nullif(trim(coalesce(engagement.invoice_number, '')), '') is not null
  or engagement.amount_paid > 0
)
and not exists (
  select 1
  from public.engagement_invoices as existing_invoice
  where existing_invoice.business_id = engagement.business_id
    and existing_invoice.engagement_id = engagement.id
);

create or replace function public.sync_engagement_payment_from_invoices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_engagement_id uuid;
  v_total_paid numeric(12, 2);
  v_fee numeric(12, 2);
  v_capped_paid numeric(12, 2);
  v_status public.payment_status;
begin
  v_business_id := coalesce(new.business_id, old.business_id);
  v_engagement_id := coalesce(new.engagement_id, old.engagement_id);

  select fee_amount
  into v_fee
  from public.engagements
  where id = v_engagement_id
    and business_id = v_business_id;

  if not found then
    return coalesce(new, old);
  end if;

  select coalesce(sum(amount_paid), 0)
  into v_total_paid
  from public.engagement_invoices
  where business_id = v_business_id
    and engagement_id = v_engagement_id;

  v_capped_paid := least(v_fee, v_total_paid);
  if v_fee = 0 or v_capped_paid = v_fee then
    v_status := 'paid';
  elsif v_capped_paid = 0 then
    v_status := 'unpaid';
  else
    v_status := 'partially_paid';
  end if;

  update public.engagements
  set
    amount_paid = v_capped_paid,
    payment_status = v_status
  where id = v_engagement_id
    and business_id = v_business_id;

  return coalesce(new, old);
end;
$$;

create trigger sync_engagement_payment_from_invoices
after insert or update or delete on public.engagement_invoices
for each row execute function public.sync_engagement_payment_from_invoices();

create or replace function public.start_time_timer(
  p_business_id uuid,
  p_engagement_id uuid,
  p_task_id uuid,
  p_description text,
  p_is_billable boolean default true
)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_description text := trim(coalesce(p_description, ''));
  v_hourly_rate numeric(12, 2) := 0;
  v_entry public.time_entries%rowtype;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'Only workspace members can track time.'
      using errcode = '42501';
  end if;

  if char_length(v_description) not between 2 and 500 then
    raise exception 'Description must be between 2 and 500 characters.'
      using errcode = '22023';
  end if;

  select hourly_rate
  into v_hourly_rate
  from public.engagements
  where id = p_engagement_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Choose an engagement in this business.'
      using errcode = '22023';
  end if;

  if p_task_id is not null and not exists (
    select 1
    from public.engagement_tasks as task
    where task.id = p_task_id
      and task.business_id = p_business_id
      and task.engagement_id = p_engagement_id
  ) then
    raise exception 'The selected task does not belong to this engagement.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.time_entries as active
    where active.business_id = p_business_id
      and active.user_id = v_user_id
      and active.started_at is not null
      and active.ended_at is null
  ) then
    raise exception 'Stop your active timer before starting a new one.'
      using errcode = '23505';
  end if;

  insert into public.time_entries (
    business_id,
    engagement_id,
    task_id,
    user_id,
    description,
    started_at,
    ended_at,
    duration_minutes,
    entry_date,
    is_billable,
    hourly_rate
  )
  values (
    p_business_id,
    p_engagement_id,
    p_task_id,
    v_user_id,
    v_description,
    now(),
    null,
    0,
    current_date,
    coalesce(p_is_billable, true),
    coalesce(v_hourly_rate, 0)
  )
  returning * into v_entry;

  return v_entry;
end;
$$;

create or replace function public.stop_time_timer(
  p_business_id uuid,
  p_entry_id uuid
)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_entry public.time_entries%rowtype;
  v_minutes integer;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'Only workspace members can track time.'
      using errcode = '42501';
  end if;

  select *
  into v_entry
  from public.time_entries
  where id = p_entry_id
    and business_id = p_business_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Active timer not found.' using errcode = 'P0002';
  end if;

  if v_entry.ended_at is not null or v_entry.started_at is null then
    raise exception 'This timer has already been stopped.'
      using errcode = '22023';
  end if;

  v_minutes := greatest(
    1,
    least(14400, round(extract(epoch from (now() - v_entry.started_at)) / 60)::integer)
  );

  update public.time_entries
  set
    ended_at = now(),
    duration_minutes = v_minutes
  where id = p_entry_id
    and business_id = p_business_id
  returning * into v_entry;

  return v_entry;
end;
$$;

create or replace function public.log_manual_time_entry(
  p_business_id uuid,
  p_engagement_id uuid,
  p_task_id uuid,
  p_entry_date date,
  p_duration_minutes integer,
  p_description text,
  p_is_billable boolean default true
)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_description text := trim(coalesce(p_description, ''));
  v_hourly_rate numeric(12, 2) := 0;
  v_entry public.time_entries%rowtype;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'Only workspace members can log time.'
      using errcode = '42501';
  end if;

  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 1440 then
    raise exception 'Enter duration between 1 and 1440 minutes.'
      using errcode = '22023';
  end if;

  if char_length(v_description) not between 2 and 500 then
    raise exception 'Description must be between 2 and 500 characters.'
      using errcode = '22023';
  end if;

  select hourly_rate
  into v_hourly_rate
  from public.engagements
  where id = p_engagement_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Choose an engagement in this business.'
      using errcode = '22023';
  end if;

  if p_task_id is not null and not exists (
    select 1
    from public.engagement_tasks as task
    where task.id = p_task_id
      and task.business_id = p_business_id
      and task.engagement_id = p_engagement_id
  ) then
    raise exception 'The selected task does not belong to this engagement.'
      using errcode = '22023';
  end if;

  insert into public.time_entries (
    business_id,
    engagement_id,
    task_id,
    user_id,
    description,
    started_at,
    ended_at,
    duration_minutes,
    entry_date,
    is_billable,
    hourly_rate
  )
  values (
    p_business_id,
    p_engagement_id,
    p_task_id,
    v_user_id,
    v_description,
    null,
    now(),
    p_duration_minutes,
    coalesce(p_entry_date, current_date),
    coalesce(p_is_billable, true),
    coalesce(v_hourly_rate, 0)
  )
  returning * into v_entry;

  return v_entry;
end;
$$;

create or replace function public.update_assigned_task_status(
  p_business_id uuid,
  p_task_id uuid,
  p_status public.task_status
)
returns public.engagement_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_task public.engagement_tasks%rowtype;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  select *
  into v_task
  from public.engagement_tasks
  where id = p_task_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  if not public.is_business_admin(p_business_id)
    and v_task.assigned_to is distinct from v_user_id
  then
    raise exception 'You can only update the status of tasks assigned to you.'
      using errcode = '42501';
  end if;

  update public.engagement_tasks
  set status = p_status
  where id = p_task_id
    and business_id = p_business_id
  returning * into v_task;

  return v_task;
end;
$$;

create or replace function public.add_task_comment(
  p_business_id uuid,
  p_task_id uuid,
  p_body text
)
returns public.task_comments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_body text := trim(coalesce(p_body, ''));
  v_task public.engagement_tasks%rowtype;
  v_comment public.task_comments%rowtype;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if char_length(v_body) not between 1 and 1000 then
    raise exception 'Comment must be between 1 and 1000 characters.'
      using errcode = '22023';
  end if;

  select *
  into v_task
  from public.engagement_tasks
  where id = p_task_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  if not public.is_business_admin(p_business_id)
    and v_task.assigned_to is distinct from v_user_id
  then
    raise exception 'You can only add progress notes to tasks assigned to you.'
      using errcode = '42501';
  end if;

  insert into public.task_comments (
    business_id,
    task_id,
    author_id,
    body
  )
  values (
    p_business_id,
    p_task_id,
    v_user_id,
    v_body
  )
  returning * into v_comment;

  return v_comment;
end;
$$;

create or replace function public.save_engagement_invoice(
  p_business_id uuid,
  p_invoice_id uuid,
  p_engagement_id uuid,
  p_invoice_number text,
  p_title text,
  p_amount numeric,
  p_amount_paid numeric,
  p_issue_date date,
  p_due_date date,
  p_notes text
)
returns public.engagement_invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.engagement_invoices%rowtype;
  v_number text := trim(coalesce(p_invoice_number, ''));
  v_title text := trim(coalesce(p_title, ''));
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_status public.payment_status;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage invoices.'
      using errcode = '42501';
  end if;

  if char_length(v_number) not between 2 and 64 then
    raise exception 'Invoice number must be between 2 and 64 characters.'
      using errcode = '22023';
  end if;

  if char_length(v_title) not between 2 and 140 then
    raise exception 'Invoice title must be between 2 and 140 characters.'
      using errcode = '22023';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
    or p_amount_paid is null or p_amount_paid < 0 or p_amount_paid <> round(p_amount_paid, 2)
  then
    raise exception 'Enter valid invoice and payment amounts with up to 2 decimals.'
      using errcode = '22023';
  end if;

  if p_amount_paid > p_amount then
    raise exception 'Amount paid cannot exceed the invoice amount.'
      using errcode = '22023';
  end if;

  if p_issue_date is null or p_due_date is null or p_due_date < p_issue_date then
    raise exception 'Due date must be on or after the issue date.'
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

  if p_amount_paid = p_amount then
    v_status := 'paid';
  elsif p_amount_paid = 0 then
    v_status := 'unpaid';
  else
    v_status := 'partially_paid';
  end if;

  if p_invoice_id is null then
    insert into public.engagement_invoices (
      business_id,
      engagement_id,
      invoice_number,
      title,
      amount,
      amount_paid,
      status,
      issue_date,
      due_date,
      notes
    )
    values (
      p_business_id,
      p_engagement_id,
      v_number,
      v_title,
      p_amount,
      p_amount_paid,
      v_status,
      p_issue_date,
      p_due_date,
      v_notes
    )
    returning * into v_invoice;
  else
    update public.engagement_invoices
    set
      engagement_id = p_engagement_id,
      invoice_number = v_number,
      title = v_title,
      amount = p_amount,
      amount_paid = p_amount_paid,
      status = v_status,
      issue_date = p_issue_date,
      due_date = p_due_date,
      notes = v_notes
    where id = p_invoice_id
      and business_id = p_business_id
    returning * into v_invoice;

    if not found then
      raise exception 'Invoice not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_invoice;
end;
$$;

create or replace function public.record_invoice_payment(
  p_business_id uuid,
  p_invoice_id uuid,
  p_amount_paid numeric
)
returns public.engagement_invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.engagement_invoices%rowtype;
  v_status public.payment_status;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can record invoice payments.'
      using errcode = '42501';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 or p_amount_paid <> round(p_amount_paid, 2) then
    raise exception 'Enter a valid amount paid with up to 2 decimals.'
      using errcode = '22023';
  end if;

  select *
  into v_invoice
  from public.engagement_invoices
  where id = p_invoice_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;

  if p_amount_paid > v_invoice.amount then
    raise exception 'Amount paid cannot exceed the invoice amount.'
      using errcode = '22023';
  end if;

  if p_amount_paid = v_invoice.amount then
    v_status := 'paid';
  elsif p_amount_paid = 0 then
    v_status := 'unpaid';
  else
    v_status := 'partially_paid';
  end if;

  update public.engagement_invoices
  set
    amount_paid = p_amount_paid,
    status = v_status
  where id = p_invoice_id
    and business_id = p_business_id
  returning * into v_invoice;

  return v_invoice;
end;
$$;

revoke all on function public.sync_engagement_payment_from_invoices() from public, anon, authenticated;
revoke all on function public.start_time_timer(uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.stop_time_timer(uuid, uuid) from public, anon, authenticated;
revoke all on function public.log_manual_time_entry(uuid, uuid, uuid, date, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.update_assigned_task_status(uuid, uuid, public.task_status) from public, anon, authenticated;
revoke all on function public.add_task_comment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.save_engagement_invoice(uuid, uuid, uuid, text, text, numeric, numeric, date, date, text) from public, anon, authenticated;
revoke all on function public.record_invoice_payment(uuid, uuid, numeric) from public, anon, authenticated;

grant execute on function public.start_time_timer(uuid, uuid, uuid, text, boolean) to authenticated;
grant execute on function public.stop_time_timer(uuid, uuid) to authenticated;
grant execute on function public.log_manual_time_entry(uuid, uuid, uuid, date, integer, text, boolean) to authenticated;
grant execute on function public.update_assigned_task_status(uuid, uuid, public.task_status) to authenticated;
grant execute on function public.add_task_comment(uuid, uuid, text) to authenticated;
grant execute on function public.save_engagement_invoice(uuid, uuid, uuid, text, text, numeric, numeric, date, date, text) to authenticated;
grant execute on function public.record_invoice_payment(uuid, uuid, numeric) to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('time-tracking', false, array['engagements']),
  ('invoices', false, array['engagements'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('consulting', 'time-tracking', true, true),
  ('consulting', 'invoices', true, true)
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
where business.industry_key = 'consulting'
on conflict (business_id, module_key) do nothing;

create policy "Business admins can delete engagement invoices"
on public.engagement_invoices
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

grant delete on table public.engagement_invoices to authenticated;

create policy "Members can delete own time entries and admins can delete any"
on public.time_entries
for delete
to authenticated
using (
  (select public.is_business_member(business_id))
  and (
    user_id = (select auth.uid())
    or (select public.is_business_admin(business_id))
  )
);

grant delete on table public.time_entries to authenticated;
