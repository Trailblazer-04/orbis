-- Manufacturing Phase 3: Production Costing & Profitability + Workforce & Machine Management

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'machine_status'
  ) then
    create type public.machine_status as enum (
      'available',
      'in_use',
      'maintenance',
      'offline'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'production_cost_type'
  ) then
    create type public.production_cost_type as enum (
      'labor',
      'machine',
      'overhead',
      'other'
    );
  end if;
end;
$$;

create table if not exists public.machines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  code text not null check (length(trim(code)) between 1 and 40),
  work_center text check (work_center is null or length(trim(work_center)) <= 80),
  status public.machine_status not null default 'available',
  hourly_operating_cost numeric(12, 2) not null default 0 check (hourly_operating_cost >= 0),
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint machines_business_id_id_key unique (business_id, id),
  constraint machines_unique_code_per_business unique (business_id, code)
);

create index if not exists machines_business_status_idx
  on public.machines (business_id, status, name);

drop trigger if exists set_machines_updated_at on public.machines;
create trigger set_machines_updated_at
before update on public.machines
for each row execute function public.set_updated_at();

alter table public.machines enable row level security;

drop policy if exists "Business members can view machines" on public.machines;
create policy "Business members can view machines"
on public.machines
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert machines" on public.machines;
create policy "Business admins can insert machines"
on public.machines
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update machines" on public.machines;
create policy "Business admins can update machines"
on public.machines
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can delete machines" on public.machines;
create policy "Business admins can delete machines"
on public.machines
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.machines from anon, authenticated;
grant select, insert, update, delete on table public.machines to authenticated;

create table if not exists public.production_workers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  role_title text not null default 'Production Operator' check (length(trim(role_title)) between 2 and 80),
  shift text not null default 'Day Shift' check (length(trim(shift)) between 2 and 40),
  hourly_rate numeric(12, 2) not null default 0 check (hourly_rate >= 0),
  is_active boolean not null default true,
  responsibilities text check (responsibilities is null or length(responsibilities) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_workers_business_id_id_key unique (business_id, id)
);

create index if not exists production_workers_business_active_idx
  on public.production_workers (business_id, is_active, full_name);

drop trigger if exists set_production_workers_updated_at on public.production_workers;
create trigger set_production_workers_updated_at
before update on public.production_workers
for each row execute function public.set_updated_at();

alter table public.production_workers enable row level security;

drop policy if exists "Business members can view production workers" on public.production_workers;
create policy "Business members can view production workers"
on public.production_workers
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert production workers" on public.production_workers;
create policy "Business admins can insert production workers"
on public.production_workers
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update production workers" on public.production_workers;
create policy "Business admins can update production workers"
on public.production_workers
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can delete production workers" on public.production_workers;
create policy "Business admins can delete production workers"
on public.production_workers
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.production_workers from anon, authenticated;
grant select, insert, update, delete on table public.production_workers to authenticated;

alter table public.production_orders
  add column if not exists machine_id uuid,
  add column if not exists worker_id uuid,
  add column if not exists scheduled_date date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_orders_business_machine_fkey'
  ) then
    alter table public.production_orders
      add constraint production_orders_business_machine_fkey
      foreign key (business_id, machine_id)
      references public.machines (business_id, id)
      on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_orders_business_worker_fkey'
  ) then
    alter table public.production_orders
      add constraint production_orders_business_worker_fkey
      foreign key (business_id, worker_id)
      references public.production_workers (business_id, id)
      on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_orders_business_id_id_key'
  ) then
    alter table public.production_orders
      add constraint production_orders_business_id_id_key
      unique (business_id, id);
  end if;
end;
$$;

create index if not exists production_orders_machine_idx
  on public.production_orders (business_id, machine_id, status);

create index if not exists production_orders_worker_idx
  on public.production_orders (business_id, worker_id, status);

create table if not exists public.production_cost_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  production_order_id uuid not null,
  cost_type public.production_cost_type not null,
  description text not null check (length(trim(description)) between 2 and 160),
  hours numeric(10, 2) not null default 0 check (hours >= 0),
  rate numeric(12, 2) not null default 0 check (rate >= 0),
  amount numeric(12, 2) not null check (amount >= 0),
  worker_id uuid,
  machine_id uuid,
  incurred_at date not null default current_date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint production_cost_entries_business_order_fkey
    foreign key (business_id, production_order_id)
    references public.production_orders (business_id, id)
    on delete cascade,
  constraint production_cost_entries_business_worker_fkey
    foreign key (business_id, worker_id)
    references public.production_workers (business_id, id)
    on delete set null,
  constraint production_cost_entries_business_machine_fkey
    foreign key (business_id, machine_id)
    references public.machines (business_id, id)
    on delete set null
);

create index if not exists production_cost_entries_order_idx
  on public.production_cost_entries (business_id, production_order_id, incurred_at desc);

alter table public.production_cost_entries enable row level security;

drop policy if exists "Business members can view production cost entries" on public.production_cost_entries;
create policy "Business members can view production cost entries"
on public.production_cost_entries
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert production cost entries" on public.production_cost_entries;
create policy "Business admins can insert production cost entries"
on public.production_cost_entries
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can delete production cost entries" on public.production_cost_entries;
create policy "Business admins can delete production cost entries"
on public.production_cost_entries
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.production_cost_entries from anon, authenticated;
grant select, insert, delete on table public.production_cost_entries to authenticated;

create or replace function public.assign_production_resources(
  p_business_id uuid,
  p_order_id uuid,
  p_machine_id uuid,
  p_worker_id uuid,
  p_scheduled_date date
)
returns public.production_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.production_orders%rowtype;
  v_machine public.machines%rowtype;
  v_worker public.production_workers%rowtype;
  v_assigned_user_id uuid := null;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can assign production resources.'
      using errcode = '42501';
  end if;

  select *
  into v_order
  from public.production_orders
  where id = p_order_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Production order not found.' using errcode = 'P0002';
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'Completed or cancelled production orders cannot be reassigned.'
      using errcode = '22023';
  end if;

  if p_machine_id is not null then
    select *
    into v_machine
    from public.machines
    where id = p_machine_id
      and business_id = p_business_id;

    if not found then
      raise exception 'Choose a valid machine in this workspace.'
        using errcode = '22023';
    end if;

    if v_machine.status = 'offline' then
      raise exception 'Machine "%" is offline and cannot be assigned.', v_machine.name
        using errcode = '22023';
    end if;

    if v_order.status = 'in_progress' and v_machine.status = 'maintenance' then
      raise exception 'Machine "%" is in maintenance and cannot run an active order.', v_machine.name
        using errcode = '22023';
    end if;
  end if;

  if p_worker_id is not null then
    select *
    into v_worker
    from public.production_workers
    where id = p_worker_id
      and business_id = p_business_id;

    if not found then
      raise exception 'Choose a valid production worker in this workspace.'
        using errcode = '22023';
    end if;

    if not v_worker.is_active then
      raise exception 'Worker "%" is inactive.', v_worker.full_name
        using errcode = '22023';
    end if;

    v_assigned_user_id := v_worker.user_id;
  else
    v_assigned_user_id := v_order.assigned_to;
  end if;

  update public.production_orders
  set
    machine_id = p_machine_id,
    worker_id = p_worker_id,
    scheduled_date = coalesce(p_scheduled_date, scheduled_date),
    assigned_to = v_assigned_user_id
  where id = v_order.id
  returning * into v_order;

  return v_order;
end;
$$;

create or replace function public.transition_production_order(
  p_business_id uuid,
  p_order_id uuid,
  p_next_status public.production_status
)
returns public.production_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.production_orders%rowtype;
  v_mat record;
  v_stock integer;
  v_qc_enabled boolean := false;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can update production orders.'
      using errcode = '42501';
  end if;

  select *
  into v_order
  from public.production_orders
  where id = p_order_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Production order not found.' using errcode = 'P0002';
  end if;

  if p_next_status = v_order.status then
    return v_order;
  end if;

  if not (
    (v_order.status = 'planned' and p_next_status in ('in_progress', 'cancelled'))
    or (v_order.status = 'in_progress' and p_next_status in ('completed', 'cancelled'))
  ) then
    raise exception 'That production order status change is not allowed.'
      using errcode = '22023';
  end if;

  if v_order.status = 'planned' and p_next_status = 'in_progress' then
    for v_mat in
      select *
      from public.production_order_materials
      where production_order_id = v_order.id
        and business_id = p_business_id
      order by material_id
    loop
      select available_stock
      into v_stock
      from public.products
      where id = v_mat.material_id
        and business_id = p_business_id
      for update;

      if not found then
        raise exception 'Raw material "%" no longer exists.', v_mat.material_name
          using errcode = 'P0002';
      end if;

      if v_stock < v_mat.quantity_required then
        raise exception 'Insufficient stock for "%": % available, % required.',
          v_mat.material_name, v_stock, v_mat.quantity_required
          using errcode = '22023';
      end if;

      perform set_config('orbis.inventory_movement_type', 'production_consumption', true);
      perform set_config(
        'orbis.inventory_movement_reason',
        'Consumed for production order ' || v_order.order_number || '.',
        true
      );
      perform set_config('orbis.inventory_order_id', '', true);

      update public.products
      set available_stock = available_stock - v_mat.quantity_required
      where id = v_mat.material_id
        and business_id = p_business_id;

      update public.production_order_materials
      set quantity_consumed = v_mat.quantity_required
      where id = v_mat.id;
    end loop;

    if v_order.machine_id is not null then
      update public.machines
      set status = 'in_use'
      where id = v_order.machine_id
        and business_id = p_business_id
        and status = 'available';
    end if;

    update public.production_orders
    set
      status = 'in_progress',
      materials_consumed = true,
      started_at = coalesce(started_at, now())
    where id = v_order.id
    returning * into v_order;
  elsif v_order.status = 'in_progress' and p_next_status = 'completed' then
    select exists (
      select 1
      from public.business_modules
      where business_id = p_business_id
        and module_key = 'quality-control'
    )
    into v_qc_enabled;

    if v_qc_enabled then
      update public.production_orders
      set
        status = 'completed',
        qc_status = 'pending_inspection',
        quantity_produced = 0,
        completed_at = now()
      where id = v_order.id
      returning * into v_order;
    else
      perform available_stock
      from public.products
      where id = v_order.product_id
        and business_id = p_business_id
      for update;

      perform set_config('orbis.inventory_movement_type', 'production_output', true);
      perform set_config(
        'orbis.inventory_movement_reason',
        'Finished goods from production order ' || v_order.order_number || '.',
        true
      );
      perform set_config('orbis.inventory_order_id', '', true);

      update public.products
      set available_stock = available_stock + v_order.quantity_to_produce
      where id = v_order.product_id
        and business_id = p_business_id;

      update public.production_orders
      set
        status = 'completed',
        qc_status = 'not_applicable',
        quantity_produced = v_order.quantity_to_produce,
        completed_at = now()
      where id = v_order.id
      returning * into v_order;
    end if;

    if v_order.machine_id is not null and not exists (
      select 1
      from public.production_orders
      where business_id = p_business_id
        and machine_id = v_order.machine_id
        and status = 'in_progress'
        and id <> v_order.id
    ) then
      update public.machines
      set status = 'available'
      where id = v_order.machine_id
        and business_id = p_business_id
        and status = 'in_use';
    end if;
  else
    update public.production_orders
    set status = p_next_status
    where id = v_order.id
    returning * into v_order;

    if v_order.machine_id is not null and not exists (
      select 1
      from public.production_orders
      where business_id = p_business_id
        and machine_id = v_order.machine_id
        and status = 'in_progress'
        and id <> v_order.id
    ) then
      update public.machines
      set status = 'available'
      where id = v_order.machine_id
        and business_id = p_business_id
        and status = 'in_use';
    end if;
  end if;

  return v_order;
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

revoke all on function public.assign_production_resources(uuid, uuid, uuid, uuid, date)
  from public, anon, authenticated;
grant execute on function public.assign_production_resources(uuid, uuid, uuid, uuid, date)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('production-costing', false, array['products', 'inventory', 'production']),
  ('workforce-machines', false, array['products', 'production'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('manufacturing', 'production-costing', true, true),
  ('manufacturing', 'workforce-machines', true, true)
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
where business.industry_key = 'manufacturing'
on conflict (business_id, module_key) do nothing;
