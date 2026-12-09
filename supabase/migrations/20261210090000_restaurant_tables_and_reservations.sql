-- Restaurant Table Management & Reservation System

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'dining_table_status'
  ) then
    create type public.dining_table_status as enum (
      'available',
      'occupied',
      'reserved',
      'cleaning'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'reservation_status'
  ) then
    create type public.reservation_status as enum (
      'pending',
      'confirmed',
      'seated',
      'completed',
      'cancelled',
      'no_show'
    );
  end if;
end;
$$;

create table if not exists public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  table_number text not null check (length(trim(table_number)) between 1 and 30),
  section text not null default 'Main Dining' check (length(trim(section)) between 1 and 50),
  capacity integer not null check (capacity between 1 and 40),
  status public.dining_table_status not null default 'available',
  current_order_id uuid,
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dining_tables_business_id_id_key unique (business_id, id),
  constraint dining_tables_unique_number unique (business_id, table_number),
  constraint dining_tables_business_order_fkey
    foreign key (business_id, current_order_id)
    references public.orders (business_id, id)
    on delete set null
);

create index if not exists dining_tables_business_section_idx
  on public.dining_tables (business_id, section, table_number);

drop trigger if exists set_dining_tables_updated_at on public.dining_tables;
create trigger set_dining_tables_updated_at
before update on public.dining_tables
for each row execute function public.set_updated_at();

alter table public.dining_tables enable row level security;

drop policy if exists "Business members can view dining tables" on public.dining_tables;
create policy "Business members can view dining tables"
on public.dining_tables
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business members can update dining tables" on public.dining_tables;
create policy "Business members can update dining tables"
on public.dining_tables
for update
to authenticated
using ((select public.is_business_member(business_id)))
with check ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert dining tables" on public.dining_tables;
create policy "Business admins can insert dining tables"
on public.dining_tables
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can delete dining tables" on public.dining_tables;
create policy "Business admins can delete dining tables"
on public.dining_tables
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.dining_tables from anon, authenticated;
grant select, insert, update, delete on table public.dining_tables to authenticated;

create table if not exists public.table_reservations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  table_id uuid,
  customer_id uuid,
  guest_name text not null check (length(trim(guest_name)) between 2 and 120),
  guest_phone text check (guest_phone is null or length(trim(guest_phone)) <= 40),
  party_size integer not null check (party_size between 1 and 40),
  reservation_date date not null,
  start_time time not null,
  duration_minutes integer not null default 90 check (duration_minutes between 15 and 360),
  status public.reservation_status not null default 'confirmed',
  is_walk_in boolean not null default false,
  order_id uuid,
  notes text check (notes is null or length(notes) <= 1000),
  seated_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint table_reservations_business_table_fkey
    foreign key (business_id, table_id)
    references public.dining_tables (business_id, id)
    on delete set null,
  constraint table_reservations_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete set null,
  constraint table_reservations_business_order_fkey
    foreign key (business_id, order_id)
    references public.orders (business_id, id)
    on delete set null
);

create index if not exists table_reservations_business_date_idx
  on public.table_reservations (business_id, reservation_date, start_time);

drop trigger if exists set_table_reservations_updated_at on public.table_reservations;
create trigger set_table_reservations_updated_at
before update on public.table_reservations
for each row execute function public.set_updated_at();

alter table public.table_reservations enable row level security;

drop policy if exists "Business members can view table reservations" on public.table_reservations;
create policy "Business members can view table reservations"
on public.table_reservations
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business members can insert table reservations" on public.table_reservations;
create policy "Business members can insert table reservations"
on public.table_reservations
for insert
to authenticated
with check ((select public.is_business_member(business_id)));

drop policy if exists "Business members can update table reservations" on public.table_reservations;
create policy "Business members can update table reservations"
on public.table_reservations
for update
to authenticated
using ((select public.is_business_member(business_id)))
with check ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can delete table reservations" on public.table_reservations;
create policy "Business admins can delete table reservations"
on public.table_reservations
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.table_reservations from anon, authenticated;
grant select, insert, update, delete on table public.table_reservations to authenticated;

create or replace function public.check_table_reservation_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table public.dining_tables%rowtype;
  v_new_start timestamp;
  v_new_end timestamp;
begin
  if new.table_id is null or new.status not in ('pending', 'confirmed', 'seated') then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext(new.business_id::text || ':' || new.table_id::text));

  select *
  into v_table
  from public.dining_tables
  where id = new.table_id
    and business_id = new.business_id;

  if not found then
    raise exception 'Choose a valid dining table in this workspace.'
      using errcode = '22023';
  end if;

  if new.party_size > v_table.capacity then
    raise exception 'Party size (%) exceeds Table % capacity (% seats).',
      new.party_size, v_table.table_number, v_table.capacity
      using errcode = '22023';
  end if;

  v_new_start := new.reservation_date::timestamp + new.start_time;
  v_new_end := v_new_start + make_interval(mins => new.duration_minutes);

  if exists (
    select 1
    from public.table_reservations as existing
    where existing.business_id = new.business_id
      and existing.table_id = new.table_id
      and existing.id <> new.id
      and existing.status in ('pending', 'confirmed', 'seated')
      and existing.reservation_date = new.reservation_date
      and (existing.reservation_date::timestamp + existing.start_time) < v_new_end
      and ((existing.reservation_date::timestamp + existing.start_time) + make_interval(mins => existing.duration_minutes)) > v_new_start
  ) then
    raise exception 'Table % is already reserved or occupied during this time slot.',
      v_table.table_number
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

drop trigger if exists check_table_reservation_overlap_trigger on public.table_reservations;
create trigger check_table_reservation_overlap_trigger
before insert or update on public.table_reservations
for each row execute function public.check_table_reservation_overlap();

create or replace function public.transition_table_reservation(
  p_business_id uuid,
  p_reservation_id uuid,
  p_next_status public.reservation_status
)
returns public.table_reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.table_reservations%rowtype;
  v_table_number text;
  v_now timestamptz := now();
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to update reservations in this workspace.'
      using errcode = '42501';
  end if;

  select *
  into v_res
  from public.table_reservations
  where id = p_reservation_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Reservation not found.' using errcode = 'P0002';
  end if;

  update public.table_reservations
  set
    status = p_next_status,
    seated_at = case when p_next_status = 'seated' then coalesce(seated_at, v_now) else seated_at end,
    completed_at = case when p_next_status = 'completed' then coalesce(completed_at, v_now) else completed_at end
  where id = v_res.id
  returning * into v_res;

  if v_res.table_id is not null then
    select table_number
    into v_table_number
    from public.dining_tables
    where id = v_res.table_id
      and business_id = p_business_id;

    if p_next_status = 'seated' then
      update public.dining_tables
      set
        status = 'occupied',
        current_order_id = coalesce(v_res.order_id, current_order_id)
      where id = v_res.table_id
        and business_id = p_business_id;

      if v_res.order_id is not null and v_table_number is not null then
        update public.kitchen_tickets
        set table_or_channel = 'Table ' || v_table_number
        where business_id = p_business_id
          and order_id = v_res.order_id;
      end if;
    elsif p_next_status in ('completed', 'cancelled', 'no_show') then
      if not exists (
        select 1
        from public.table_reservations
        where business_id = p_business_id
          and table_id = v_res.table_id
          and status = 'seated'
          and id <> v_res.id
      ) then
        update public.dining_tables
        set
          status = 'available',
          current_order_id = case
            when current_order_id = v_res.order_id then null
            else current_order_id
          end
        where id = v_res.table_id
          and business_id = p_business_id;
      end if;
    end if;
  end if;

  return v_res;
end;
$$;

create or replace function public.sync_order_completion_to_tables()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('delivered', 'cancelled') and old.status not in ('delivered', 'cancelled') then
    update public.table_reservations
    set
      status = case when new.status = 'delivered' then 'completed'::public.reservation_status else 'cancelled'::public.reservation_status end,
      completed_at = case when new.status = 'delivered' then coalesce(completed_at, now()) else completed_at end
    where business_id = new.business_id
      and order_id = new.id
      and status = 'seated';

    update public.dining_tables
    set
      status = 'available',
      current_order_id = null
    where business_id = new.business_id
      and current_order_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_order_completion_to_tables_trigger on public.orders;
create trigger sync_order_completion_to_tables_trigger
after update of status on public.orders
for each row execute function public.sync_order_completion_to_tables();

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

  delete from public.table_reservations where business_id = p_business_id;
  delete from public.dining_tables where business_id = p_business_id;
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

revoke all on function public.transition_table_reservation(uuid, uuid, public.reservation_status)
  from public, anon, authenticated;
grant execute on function public.transition_table_reservation(uuid, uuid, public.reservation_status)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('tables', false, array['orders', 'customers'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('restaurant', 'tables', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'tables'
from public.businesses as business
where business.industry_key = 'restaurant'
on conflict (business_id, module_key) do nothing;
