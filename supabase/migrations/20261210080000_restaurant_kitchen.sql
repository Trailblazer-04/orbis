-- Restaurant Kitchen & Order Management workflow

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'kitchen_ticket_status'
  ) then
    create type public.kitchen_ticket_status as enum (
      'queued',
      'preparing',
      'ready',
      'served',
      'cancelled'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'kitchen_ticket_priority'
  ) then
    create type public.kitchen_ticket_priority as enum (
      'normal',
      'high',
      'rush'
    );
  end if;
end;
$$;

create table if not exists public.kitchen_tickets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_id uuid not null,
  status public.kitchen_ticket_status not null default 'queued',
  priority public.kitchen_ticket_priority not null default 'normal',
  station text check (station is null or length(trim(station)) <= 60),
  table_or_channel text check (table_or_channel is null or length(trim(table_or_channel)) <= 60),
  target_prep_minutes integer not null default 15 check (target_prep_minutes between 1 and 240),
  assigned_cook text check (assigned_cook is null or length(trim(assigned_cook)) <= 80),
  kitchen_notes text check (kitchen_notes is null or length(kitchen_notes) <= 1000),
  queued_at timestamptz not null default now(),
  prep_started_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kitchen_tickets_business_order_fkey
    foreign key (business_id, order_id)
    references public.orders (business_id, id)
    on delete cascade,
  constraint kitchen_tickets_unique_order unique (business_id, order_id)
);

create index if not exists kitchen_tickets_business_status_idx
  on public.kitchen_tickets (business_id, status, priority desc, queued_at asc);

drop trigger if exists set_kitchen_tickets_updated_at on public.kitchen_tickets;
create trigger set_kitchen_tickets_updated_at
before update on public.kitchen_tickets
for each row execute function public.set_updated_at();

alter table public.kitchen_tickets enable row level security;

drop policy if exists "Business members can view kitchen tickets" on public.kitchen_tickets;
create policy "Business members can view kitchen tickets"
on public.kitchen_tickets
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business members can update kitchen tickets" on public.kitchen_tickets;
create policy "Business members can update kitchen tickets"
on public.kitchen_tickets
for update
to authenticated
using ((select public.is_business_member(business_id)))
with check ((select public.is_business_member(business_id)));

revoke all on table public.kitchen_tickets from anon, authenticated;
grant select, update on table public.kitchen_tickets to authenticated;

create or replace function public.sync_order_to_kitchen_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.business_modules as bm
    where bm.business_id = new.business_id
      and bm.module_key = 'kitchen'
  ) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'cancelled' then
      insert into public.kitchen_tickets (
        business_id,
        order_id,
        status,
        queued_at
      )
      values (
        new.business_id,
        new.id,
        case when new.status = 'delivered' then 'served'::public.kitchen_ticket_status else 'queued'::public.kitchen_ticket_status end,
        coalesce(new.created_at, now())
      )
      on conflict (business_id, order_id) do nothing;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status = 'cancelled' and old.status <> 'cancelled' then
      update public.kitchen_tickets
      set status = 'cancelled'
      where business_id = new.business_id
        and order_id = new.id
        and status not in ('served', 'cancelled');
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_order_to_kitchen_ticket_trigger on public.orders;
create trigger sync_order_to_kitchen_ticket_trigger
after insert or update of status on public.orders
for each row execute function public.sync_order_to_kitchen_ticket();

create or replace function public.transition_kitchen_ticket(
  p_business_id uuid,
  p_ticket_id uuid,
  p_next_status public.kitchen_ticket_status
)
returns public.kitchen_tickets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ticket public.kitchen_tickets%rowtype;
  v_now timestamptz := now();
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to update kitchen tickets in this workspace.'
      using errcode = '42501';
  end if;

  select *
  into v_ticket
  from public.kitchen_tickets
  where id = p_ticket_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Kitchen ticket not found.' using errcode = 'P0002';
  end if;

  if p_next_status = v_ticket.status then
    return v_ticket;
  end if;

  update public.kitchen_tickets
  set
    status = p_next_status,
    prep_started_at = case
      when p_next_status in ('preparing', 'ready', 'served') then coalesce(prep_started_at, v_now)
      else prep_started_at
    end,
    ready_at = case
      when p_next_status in ('ready', 'served') then coalesce(ready_at, v_now)
      when p_next_status in ('queued', 'preparing') then null
      else ready_at
    end,
    served_at = case
      when p_next_status = 'served' then coalesce(served_at, v_now)
      when p_next_status in ('queued', 'preparing', 'ready') then null
      else served_at
    end
  where id = v_ticket.id
  returning * into v_ticket;

  if p_next_status = 'preparing' then
    update public.orders
    set status = 'processing'
    where id = v_ticket.order_id
      and business_id = p_business_id
      and status in ('pending', 'confirmed');
  elsif p_next_status = 'served' then
    update public.orders
    set status = 'delivered'
    where id = v_ticket.order_id
      and business_id = p_business_id
      and status <> 'cancelled';
  elsif p_next_status = 'cancelled' then
    update public.orders
    set status = 'cancelled'
    where id = v_ticket.order_id
      and business_id = p_business_id
      and status not in ('delivered', 'cancelled');
  end if;

  return v_ticket;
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

  delete from public.kitchen_tickets where business_id = p_business_id;
  delete from public.production_cost_entries where business_id = p_business_id;
  delete from public.purchase_order_items where business_id = p_business_id;
  delete from public.purchase_orders where business_id = p_business_id;
  delete from public.suppliers where business_id = p_business_id;
  delete from public.quality_inspections where business_id = p_business_id;
  delete from public.production_order_materials where business_id = p_business_id;
  delete from public.production_orders where business_id = p_business_id;
  delete from public.production_workers where business_id = p_business_id;
  delete from public.machines where business_id = p_business_id;
  delete from public.bom_items where business_id = p_business_id;
  delete from public.bill_of_materials where business_id = p_business_id;
  delete from public.campaign_channel_metrics where business_id = p_business_id;
  delete from public.content_posts where business_id = p_business_id;
  delete from public.deliverable_reviews where business_id = p_business_id;
  delete from public.deliverable_versions where business_id = p_business_id;
  delete from public.deliverables where business_id = p_business_id;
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

revoke all on function public.transition_kitchen_ticket(uuid, uuid, public.kitchen_ticket_status)
  from public, anon, authenticated;
grant execute on function public.transition_kitchen_ticket(uuid, uuid, public.kitchen_ticket_status)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('kitchen', false, array['orders', 'products'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('restaurant', 'kitchen', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'kitchen'
from public.businesses as business
where business.industry_key = 'restaurant'
on conflict (business_id, module_key) do nothing;

-- Backfill existing non-cancelled orders for restaurant businesses into kitchen_tickets
insert into public.kitchen_tickets (business_id, order_id, status, queued_at)
select
  o.business_id,
  o.id,
  case
    when o.status = 'delivered' then 'served'::public.kitchen_ticket_status
    when o.status = 'processing' then 'preparing'::public.kitchen_ticket_status
    else 'queued'::public.kitchen_ticket_status
  end,
  o.created_at
from public.orders as o
join public.businesses as b on b.id = o.business_id
where b.industry_key = 'restaurant'
  and o.status <> 'cancelled'
on conflict (business_id, order_id) do nothing;
