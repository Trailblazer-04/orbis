alter table public.production_orders
  add column if not exists qc_status text not null default 'not_applicable';

alter table public.production_orders
  drop constraint if exists production_orders_qc_status_check,
  add constraint production_orders_qc_status_check
    check (qc_status in ('not_applicable', 'pending_inspection', 'passed', 'rework_required', 'rejected'));

create table public.quality_inspections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  production_order_id uuid not null references public.production_orders (id) on delete cascade,
  product_id uuid not null,
  product_name text not null,
  product_sku text not null,
  inspected_quantity integer not null check (inspected_quantity > 0),
  accepted_quantity integer not null check (accepted_quantity >= 0),
  rejected_quantity integer not null check (rejected_quantity >= 0),
  defect_notes text check (defect_notes is null or length(defect_notes) <= 1000),
  decision text not null check (decision in ('passed', 'rework', 'rejected')),
  stock_released boolean not null default false,
  inspected_by uuid references public.profiles (id) on delete set null,
  inspected_at timestamptz not null default now(),
  constraint quality_inspections_qty_check
    check (accepted_quantity + rejected_quantity = inspected_quantity),
  constraint quality_inspections_business_product_fkey
    foreign key (business_id, product_id)
    references public.products (business_id, id)
    on delete no action
);

create index quality_inspections_business_date_idx
  on public.quality_inspections (business_id, inspected_at desc);

alter table public.quality_inspections enable row level security;

create policy "Business members can view quality inspections"
on public.quality_inspections
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.quality_inspections from anon, authenticated;
grant select on table public.quality_inspections to authenticated;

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
  v_has_qc boolean := false;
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
    raise exception 'That production status transition is not allowed.'
      using errcode = '22023';
  end if;

  if v_order.status = 'planned' and p_next_status = 'in_progress' then
    for v_mat in
      select material_id, material_name, quantity_required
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
        raise exception 'Raw material "%" is no longer available.', v_mat.material_name;
      end if;

      if v_stock < v_mat.quantity_required then
        raise exception 'Insufficient stock for raw material "%". Available: %, required: %.',
          v_mat.material_name, v_stock, v_mat.quantity_required
          using errcode = '22023';
      end if;
    end loop;

    perform set_config('orbis.inventory_movement_type', 'production_consumption', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Materials consumed for production order ' || v_order.order_number || '.',
      true
    );
    perform set_config('orbis.inventory_order_id', '', true);

    for v_mat in
      select id, material_id, quantity_required
      from public.production_order_materials
      where production_order_id = v_order.id
        and business_id = p_business_id
      order by material_id
    loop
      update public.products
      set available_stock = available_stock - v_mat.quantity_required
      where id = v_mat.material_id
        and business_id = p_business_id;

      update public.production_order_materials
      set quantity_consumed = v_mat.quantity_required
      where id = v_mat.id;
    end loop;

    update public.production_orders
    set
      status = 'in_progress',
      materials_consumed = true,
      started_at = now()
    where id = v_order.id
    returning * into v_order;

  elsif v_order.status = 'in_progress' and p_next_status = 'completed' then
    select exists (
      select 1
      from public.business_modules as bm
      where bm.business_id = p_business_id
        and bm.module_key = 'quality-control'
    )
    into v_has_qc;

    if v_has_qc then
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
        'Finished goods produced by order ' || v_order.order_number || '.',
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

  elsif v_order.status = 'in_progress' and p_next_status = 'cancelled' then
    if v_order.materials_consumed then
      perform set_config('orbis.inventory_movement_type', 'manual_adjustment', true);
      perform set_config(
        'orbis.inventory_movement_reason',
        'Materials returned from cancelled production order ' || v_order.order_number || '.',
        true
      );
      perform set_config('orbis.inventory_order_id', '', true);

      for v_mat in
        select id, material_id, quantity_consumed
        from public.production_order_materials
        where production_order_id = v_order.id
          and business_id = p_business_id
          and quantity_consumed > 0
        order by material_id
      loop
        update public.products
        set available_stock = available_stock + v_mat.quantity_consumed
        where id = v_mat.material_id
          and business_id = p_business_id;

        update public.production_order_materials
        set quantity_consumed = 0
        where id = v_mat.id;
      end loop;
    end if;

    update public.production_orders
    set
      status = 'cancelled',
      materials_consumed = false
    where id = v_order.id
    returning * into v_order;

  else
    update public.production_orders
    set status = p_next_status
    where id = v_order.id
    returning * into v_order;
  end if;

  return v_order;
end;
$$;

create or replace function public.record_quality_inspection(
  p_business_id uuid,
  p_production_order_id uuid,
  p_accepted_quantity integer,
  p_rejected_quantity integer,
  p_decision text,
  p_defect_notes text
)
returns public.quality_inspections
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order public.production_orders%rowtype;
  v_inspection public.quality_inspections%rowtype;
  v_already_released boolean := false;
  v_release_stock boolean := false;
  v_notes text := nullif(trim(coalesce(p_defect_notes, '')), '');
begin
  if v_user_id is null or not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can record quality inspections.'
      using errcode = '42501';
  end if;

  if p_decision not in ('passed', 'rework', 'rejected') then
    raise exception 'Choose a valid inspection decision.'
      using errcode = '22023';
  end if;

  select *
  into v_order
  from public.production_orders
  where id = p_production_order_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Production order not found.' using errcode = 'P0002';
  end if;

  if v_order.status <> 'completed'
    or v_order.qc_status not in ('pending_inspection', 'rework_required')
  then
    raise exception 'This production order is not awaiting quality inspection.'
      using errcode = '22023';
  end if;

  if p_accepted_quantity is null or p_rejected_quantity is null
    or p_accepted_quantity < 0 or p_rejected_quantity < 0
    or (p_accepted_quantity + p_rejected_quantity) <> v_order.quantity_to_produce
  then
    raise exception 'Accepted + rejected quantities must equal % units.',
      v_order.quantity_to_produce
      using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.quality_inspections
    where production_order_id = v_order.id
      and business_id = p_business_id
      and stock_released = true
  )
  into v_already_released;

  v_release_stock := (not v_already_released)
    and p_decision <> 'rejected'
    and p_accepted_quantity > 0;

  if v_release_stock then
    perform available_stock
    from public.products
    where id = v_order.product_id
      and business_id = p_business_id
    for update;

    perform set_config('orbis.inventory_movement_type', 'production_output', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      format(
        'QC released %s accepted units (%s rejected) from %s.',
        p_accepted_quantity,
        p_rejected_quantity,
        v_order.order_number
      ),
      true
    );
    perform set_config('orbis.inventory_order_id', '', true);

    update public.products
    set available_stock = available_stock + p_accepted_quantity
    where id = v_order.product_id
      and business_id = p_business_id;
  end if;

  insert into public.quality_inspections (
    business_id,
    production_order_id,
    product_id,
    product_name,
    product_sku,
    inspected_quantity,
    accepted_quantity,
    rejected_quantity,
    defect_notes,
    decision,
    stock_released,
    inspected_by
  )
  values (
    p_business_id,
    v_order.id,
    v_order.product_id,
    v_order.product_name,
    v_order.product_sku,
    v_order.quantity_to_produce,
    p_accepted_quantity,
    p_rejected_quantity,
    v_notes,
    p_decision,
    v_release_stock,
    v_user_id
  )
  returning * into v_inspection;

  update public.production_orders
  set
    qc_status = case
      when p_decision = 'passed' then 'passed'
      when p_decision = 'rework' then 'rework_required'
      else 'rejected'
    end,
    quantity_produced = case
      when v_release_stock then p_accepted_quantity
      else quantity_produced
    end
  where id = v_order.id;

  return v_inspection;
end;
$$;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  contact_name text check (contact_name is null or length(contact_name) <= 120),
  email text check (email is null or length(email) <= 254),
  phone text check (phone is null or length(phone) <= 30),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_business_id_id_key unique (business_id, id)
);

create trigger set_suppliers_updated_at
before update on public.suppliers
for each row execute function public.set_updated_at();

alter table public.suppliers enable row level security;

create policy "Business members can view suppliers"
on public.suppliers
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can add suppliers"
on public.suppliers
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can update suppliers"
on public.suppliers
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can delete suppliers"
on public.suppliers
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.suppliers from anon, authenticated;
grant select, delete on table public.suppliers to authenticated;
grant insert (business_id, name, contact_name, email, phone, notes)
  on table public.suppliers to authenticated;
grant update (name, contact_name, email, phone, notes)
  on table public.suppliers to authenticated;

create type public.purchase_order_status as enum (
  'draft',
  'ordered',
  'received',
  'cancelled'
);

create sequence public.purchase_order_number_seq start with 100001;

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  po_number text not null unique
    default ('PO-' || nextval('public.purchase_order_number_seq')::text),
  supplier_id uuid not null,
  supplier_name text not null,
  expected_delivery date,
  status public.purchase_order_status not null default 'draft',
  total_cost numeric(12, 2) not null default 0 check (total_cost >= 0),
  notes text check (notes is null or length(notes) <= 1000),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_orders_business_supplier_fkey
    foreign key (business_id, supplier_id)
    references public.suppliers (business_id, id)
    on delete no action,
  constraint purchase_orders_business_id_id_key unique (business_id, id)
);

create trigger set_purchase_orders_updated_at
before update on public.purchase_orders
for each row execute function public.set_updated_at();

alter table public.purchase_orders enable row level security;

create policy "Business members can view purchase orders"
on public.purchase_orders
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.purchase_orders from anon, authenticated;
grant select on table public.purchase_orders to authenticated;
revoke all on sequence public.purchase_order_number_seq from public, anon, authenticated;

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_order_id uuid not null,
  material_id uuid not null,
  material_name text not null,
  material_sku text not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  line_total numeric(14, 2) not null check (line_total = unit_cost * quantity),
  constraint purchase_order_items_business_po_fkey
    foreign key (business_id, purchase_order_id)
    references public.purchase_orders (business_id, id)
    on delete cascade,
  constraint purchase_order_items_business_material_fkey
    foreign key (business_id, material_id)
    references public.products (business_id, id)
    on delete no action
);

alter table public.purchase_order_items enable row level security;

create policy "Business members can view purchase order items"
on public.purchase_order_items
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.purchase_order_items from anon, authenticated;
grant select on table public.purchase_order_items to authenticated;

create or replace function public.create_purchase_order(
  p_business_id uuid,
  p_supplier_id uuid,
  p_expected_delivery date,
  p_notes text,
  p_items jsonb
)
returns public.purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_supplier public.suppliers%rowtype;
  v_po public.purchase_orders%rowtype;
  v_total_cost numeric(12, 2) := 0;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_requested_count integer;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can create purchase orders.'
      using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50
  then
    raise exception 'Add between 1 and 50 materials to the purchase order.'
      using errcode = '22023';
  end if;

  select *
  into v_supplier
  from public.suppliers
  where id = p_supplier_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Choose a supplier in this business.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity integer, unit_cost numeric)
    where entry.material_id is null
      or entry.quantity is null or entry.quantity < 1
      or entry.unit_cost is null or entry.unit_cost < 0
  ) then
    raise exception 'Each purchase order item needs a material, positive quantity, and valid cost.'
      using errcode = '22023';
  end if;

  select count(*)::integer
  into v_requested_count
  from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity integer, unit_cost numeric);

  if (
    select count(*)::integer
    from public.products as p
    where p.business_id = p_business_id
      and p.id in (
        select entry.material_id
        from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity integer, unit_cost numeric)
      )
  ) <> (
    select count(distinct entry.material_id)::integer
    from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity integer, unit_cost numeric)
  ) then
    raise exception 'One or more materials do not belong to this business.'
      using errcode = '22023';
  end if;

  select coalesce(sum(entry.quantity * round(entry.unit_cost, 2)), 0)
  into v_total_cost
  from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity integer, unit_cost numeric);

  insert into public.purchase_orders (
    business_id,
    supplier_id,
    supplier_name,
    expected_delivery,
    total_cost,
    notes
  )
  values (
    p_business_id,
    v_supplier.id,
    v_supplier.name,
    p_expected_delivery,
    v_total_cost,
    v_notes
  )
  returning * into v_po;

  insert into public.purchase_order_items (
    business_id,
    purchase_order_id,
    material_id,
    material_name,
    material_sku,
    quantity,
    unit_cost,
    line_total
  )
  select
    p_business_id,
    v_po.id,
    p.id,
    p.name,
    p.sku,
    entry.quantity,
    round(entry.unit_cost, 2),
    entry.quantity * round(entry.unit_cost, 2)
  from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity integer, unit_cost numeric)
  join public.products as p
    on p.id = entry.material_id
    and p.business_id = p_business_id;

  return v_po;
end;
$$;

create or replace function public.transition_purchase_order(
  p_business_id uuid,
  p_po_id uuid,
  p_next_status public.purchase_order_status
)
returns public.purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po public.purchase_orders%rowtype;
  v_item record;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage purchase orders.'
      using errcode = '42501';
  end if;

  select *
  into v_po
  from public.purchase_orders
  where id = p_po_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Purchase order not found.' using errcode = 'P0002';
  end if;

  if p_next_status = v_po.status then
    return v_po;
  end if;

  if not (
    (v_po.status = 'draft' and p_next_status in ('ordered', 'cancelled'))
    or (v_po.status = 'ordered' and p_next_status in ('received', 'cancelled'))
  ) then
    raise exception 'That purchase order status change is not allowed.'
      using errcode = '22023';
  end if;

  if v_po.status = 'ordered' and p_next_status = 'received' then
    perform set_config('orbis.inventory_movement_type', 'stock_received', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Materials received from purchase order ' || v_po.po_number || ' (' || v_po.supplier_name || ').',
      true
    );
    perform set_config('orbis.inventory_order_id', '', true);

    for v_item in
      select material_id, sum(quantity)::integer as quantity
      from public.purchase_order_items
      where purchase_order_id = v_po.id
        and business_id = p_business_id
      group by material_id
      order by material_id
    loop
      update public.products
      set available_stock = available_stock + v_item.quantity
      where id = v_item.material_id
        and business_id = p_business_id;
    end loop;

    update public.purchase_orders
    set
      status = 'received',
      received_at = now()
    where id = v_po.id
    returning * into v_po;
  else
    update public.purchase_orders
    set status = p_next_status
    where id = v_po.id
    returning * into v_po;
  end if;

  return v_po;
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

  delete from public.purchase_order_items where business_id = p_business_id;
  delete from public.purchase_orders where business_id = p_business_id;
  delete from public.suppliers where business_id = p_business_id;
  delete from public.quality_inspections where business_id = p_business_id;
  delete from public.production_order_materials where business_id = p_business_id;
  delete from public.production_orders where business_id = p_business_id;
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

revoke all on function public.record_quality_inspection(uuid, uuid, integer, integer, text, text)
  from public, anon, authenticated;
revoke all on function public.create_purchase_order(uuid, uuid, date, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.transition_purchase_order(uuid, uuid, public.purchase_order_status)
  from public, anon, authenticated;

grant execute on function public.record_quality_inspection(uuid, uuid, integer, integer, text, text)
  to authenticated;
grant execute on function public.create_purchase_order(uuid, uuid, date, text, jsonb)
  to authenticated;
grant execute on function public.transition_purchase_order(uuid, uuid, public.purchase_order_status)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('quality-control', false, array['products', 'inventory', 'production']),
  ('procurement', false, array['products', 'inventory'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('manufacturing', 'quality-control', true, true),
  ('manufacturing', 'procurement', true, true)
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
