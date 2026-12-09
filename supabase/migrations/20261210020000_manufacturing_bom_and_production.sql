alter table public.products
  add column if not exists item_type text not null default 'finished_good';

alter table public.products
  drop constraint if exists products_item_type_check,
  add constraint products_item_type_check
    check (item_type in ('finished_good', 'raw_material', 'component'));

grant insert (item_type) on table public.products to authenticated;
grant update (item_type) on table public.products to authenticated;

alter table public.inventory_movements
  drop constraint if exists inventory_movements_movement_type_check,
  add constraint inventory_movements_movement_type_check check (
    movement_type in (
      'opening_balance',
      'stock_received',
      'manual_adjustment',
      'order_deduction',
      'order_restoration',
      'production_consumption',
      'production_output'
    )
  );

alter table public.inventory_movements
  drop constraint if exists inventory_movements_change_direction_check,
  add constraint inventory_movements_change_direction_check check (
    (movement_type in ('opening_balance', 'stock_received', 'order_restoration', 'production_output')
      and change_quantity > 0)
    or (movement_type in ('order_deduction', 'production_consumption') and change_quantity < 0)
    or movement_type = 'manual_adjustment'
  );

alter table public.inventory_movements
  drop constraint if exists inventory_movements_order_details_check,
  add constraint inventory_movements_order_details_check check (
    (movement_type in ('order_deduction', 'order_restoration')
      and order_number is not null)
    or (movement_type not in ('order_deduction', 'order_restoration')
      and order_id is null
      and order_number is null)
  );

create or replace function public.capture_product_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous_quantity integer;
  v_change_quantity integer;
  v_movement_type text;
  v_reason text;
  v_order_id uuid;
  v_order_number text;
begin
  if tg_op = 'INSERT' then
    v_previous_quantity := 0;
    v_change_quantity := new.available_stock;
    if v_change_quantity = 0 then
      return new;
    end if;
    v_movement_type := 'stock_received';
    v_reason := 'Initial stock recorded when the product was created.';
  else
    if old.available_stock = new.available_stock then
      return new;
    end if;

    v_previous_quantity := old.available_stock;
    v_change_quantity := new.available_stock - old.available_stock;
    v_movement_type := coalesce(
      nullif(current_setting('orbis.inventory_movement_type', true), ''),
      'manual_adjustment'
    );
    if v_movement_type not in (
      'stock_received',
      'manual_adjustment',
      'order_deduction',
      'order_restoration',
      'production_consumption',
      'production_output'
    ) then
      v_movement_type := 'manual_adjustment';
    end if;
    v_reason := coalesce(
      nullif(trim(current_setting('orbis.inventory_movement_reason', true)), ''),
      'Stock quantity edited in Product Management.'
    );

    if v_movement_type in ('order_deduction', 'order_restoration') then
      v_order_id := nullif(
        current_setting('orbis.inventory_order_id', true),
        ''
      )::uuid;
      if v_order_id is null then
        raise exception 'An order reference is required for order stock movements.';
      end if;

      select order_record.order_number
      into v_order_number
      from public.orders as order_record
      where order_record.id = v_order_id
        and order_record.business_id = new.business_id;

      if not found then
        raise exception 'The order for this stock movement could not be found.';
      end if;
    end if;
  end if;

  if v_movement_type = 'stock_received' and v_change_quantity < 1 then
    raise exception 'Received stock must increase the available quantity.';
  end if;
  if v_movement_type = 'order_deduction' and v_change_quantity > -1 then
    raise exception 'Order deductions must decrease the available quantity.';
  end if;
  if v_movement_type = 'order_restoration' and v_change_quantity < 1 then
    raise exception 'Order restorations must increase the available quantity.';
  end if;
  if v_movement_type = 'production_consumption' and v_change_quantity > -1 then
    raise exception 'Production consumption must decrease raw material stock.';
  end if;
  if v_movement_type = 'production_output' and v_change_quantity < 1 then
    raise exception 'Production output must increase finished product stock.';
  end if;

  insert into public.inventory_movements (
    business_id,
    product_id,
    product_name,
    product_sku,
    product_category,
    movement_type,
    previous_quantity,
    change_quantity,
    updated_quantity,
    reason,
    order_id,
    order_number,
    created_by
  )
  values (
    new.business_id,
    new.id,
    new.name,
    new.sku,
    new.category,
    v_movement_type,
    v_previous_quantity,
    v_change_quantity,
    new.available_stock,
    v_reason,
    v_order_id,
    v_order_number,
    (select auth.uid())
  );

  return new;
end;
$$;

create table public.bill_of_materials (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bill_of_materials_business_product_fkey
    foreign key (business_id, product_id)
    references public.products (business_id, id)
    on delete cascade,
  constraint bill_of_materials_unique_product unique (business_id, product_id),
  constraint bill_of_materials_business_id_id_key unique (business_id, id)
);

create trigger set_bill_of_materials_updated_at
before update on public.bill_of_materials
for each row execute function public.set_updated_at();

alter table public.bill_of_materials enable row level security;

create policy "Business members can view bill of materials"
on public.bill_of_materials
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can delete bill of materials"
on public.bill_of_materials
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.bill_of_materials from anon, authenticated;
grant select, delete on table public.bill_of_materials to authenticated;

create table public.bom_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  bom_id uuid not null,
  material_id uuid not null,
  quantity_per_unit integer not null check (quantity_per_unit > 0),
  unit_label text not null default 'units' check (length(trim(unit_label)) between 1 and 24),
  constraint bom_items_business_bom_fkey
    foreign key (business_id, bom_id)
    references public.bill_of_materials (business_id, id)
    on delete cascade,
  constraint bom_items_business_material_fkey
    foreign key (business_id, material_id)
    references public.products (business_id, id)
    on delete restrict,
  constraint bom_items_unique_material unique (bom_id, material_id)
);

alter table public.bom_items enable row level security;

create policy "Business members can view BOM items"
on public.bom_items
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.bom_items from anon, authenticated;
grant select on table public.bom_items to authenticated;

create type public.production_status as enum (
  'planned',
  'in_progress',
  'completed',
  'cancelled'
);

create sequence public.production_number_seq start with 100001;

create table public.production_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_number text not null unique
    default ('PRD-' || nextval('public.production_number_seq')::text),
  product_id uuid not null,
  product_name text not null,
  product_sku text not null,
  quantity_to_produce integer not null check (quantity_to_produce > 0),
  quantity_produced integer not null default 0
    check (quantity_produced >= 0 and quantity_produced <= quantity_to_produce),
  deadline date not null,
  assigned_to uuid references public.profiles (id) on delete set null,
  status public.production_status not null default 'planned',
  materials_consumed boolean not null default false,
  notes text check (notes is null or length(notes) <= 1000),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_orders_business_product_fkey
    foreign key (business_id, product_id)
    references public.products (business_id, id)
    on delete no action
);

create index production_orders_business_deadline_idx
  on public.production_orders (business_id, deadline asc, created_at desc);

create trigger set_production_orders_updated_at
before update on public.production_orders
for each row execute function public.set_updated_at();

alter table public.production_orders enable row level security;

create policy "Business members can view production orders"
on public.production_orders
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.production_orders from anon, authenticated;
grant select on table public.production_orders to authenticated;
revoke all on sequence public.production_number_seq from public, anon, authenticated;

create table public.production_order_materials (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  production_order_id uuid not null references public.production_orders (id) on delete cascade,
  material_id uuid not null,
  material_name text not null,
  material_sku text not null,
  quantity_required integer not null check (quantity_required > 0),
  quantity_consumed integer not null default 0 check (quantity_consumed >= 0),
  constraint production_order_materials_business_material_fkey
    foreign key (business_id, material_id)
    references public.products (business_id, id)
    on delete no action
);

alter table public.production_order_materials enable row level security;

create policy "Business members can view production order materials"
on public.production_order_materials
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.production_order_materials from anon, authenticated;
grant select on table public.production_order_materials to authenticated;

create or replace function public.save_bill_of_materials(
  p_business_id uuid,
  p_product_id uuid,
  p_notes text,
  p_items jsonb
)
returns public.bill_of_materials
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bom public.bill_of_materials%rowtype;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_requested_count integer;
  v_distinct_count integer;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage bills of materials.'
      using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50
  then
    raise exception 'Add between 1 and 50 raw materials to the bill of materials.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.products as product
    where product.id = p_product_id
      and product.business_id = p_business_id
  ) then
    raise exception 'Choose a finished product in this business.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity_per_unit integer, unit_label text)
    where entry.material_id is null
      or entry.quantity_per_unit is null
      or entry.quantity_per_unit < 1
      or entry.material_id = p_product_id
  ) then
    raise exception 'Each BOM item needs a valid material (different from the finished product) and positive quantity.'
      using errcode = '22023';
  end if;

  select count(*)::integer, count(distinct entry.material_id)::integer
  into v_requested_count, v_distinct_count
  from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity_per_unit integer, unit_label text);

  if v_requested_count <> v_distinct_count then
    raise exception 'A raw material can only appear once in a bill of materials.'
      using errcode = '22023';
  end if;

  if (
    select count(*)::integer
    from public.products as product
    where product.business_id = p_business_id
      and product.id in (
        select entry.material_id
        from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity_per_unit integer, unit_label text)
      )
  ) <> v_requested_count then
    raise exception 'One or more selected materials do not belong to this business.'
      using errcode = '22023';
  end if;

  insert into public.bill_of_materials (
    business_id,
    product_id,
    notes
  )
  values (
    p_business_id,
    p_product_id,
    v_notes
  )
  on conflict (business_id, product_id)
  do update set notes = excluded.notes
  returning * into v_bom;

  delete from public.bom_items
  where bom_id = v_bom.id
    and business_id = p_business_id;

  insert into public.bom_items (
    business_id,
    bom_id,
    material_id,
    quantity_per_unit,
    unit_label
  )
  select
    p_business_id,
    v_bom.id,
    entry.material_id,
    entry.quantity_per_unit,
    coalesce(nullif(trim(entry.unit_label), ''), 'units')
  from jsonb_to_recordset(p_items) as entry(material_id uuid, quantity_per_unit integer, unit_label text);

  return v_bom;
end;
$$;

create or replace function public.create_production_order(
  p_business_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_deadline date,
  p_assigned_to uuid,
  p_notes text
)
returns public.production_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_bom public.bill_of_materials%rowtype;
  v_order public.production_orders%rowtype;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can create production orders.'
      using errcode = '42501';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Production quantity must be at least 1.'
      using errcode = '22023';
  end if;

  if p_deadline is null then
    raise exception 'Choose a production deadline.'
      using errcode = '22023';
  end if;

  select *
  into v_product
  from public.products
  where id = p_product_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Product not found in this business.'
      using errcode = '22023';
  end if;

  select *
  into v_bom
  from public.bill_of_materials
  where business_id = p_business_id
    and product_id = p_product_id;

  if not found or not exists (
    select 1 from public.bom_items where bom_id = v_bom.id
  ) then
    raise exception 'Define a Bill of Materials for "%" before creating a production order.', v_product.name
      using errcode = '22023';
  end if;

  if p_assigned_to is not null and not exists (
    select 1 from public.business_members as member
    where member.business_id = p_business_id and member.user_id = p_assigned_to
  ) then
    raise exception 'Assigned team member must belong to this workspace.'
      using errcode = '22023';
  end if;

  insert into public.production_orders (
    business_id,
    product_id,
    product_name,
    product_sku,
    quantity_to_produce,
    deadline,
    assigned_to,
    notes
  )
  values (
    p_business_id,
    v_product.id,
    v_product.name,
    v_product.sku,
    p_quantity,
    p_deadline,
    p_assigned_to,
    v_notes
  )
  returning * into v_order;

  insert into public.production_order_materials (
    business_id,
    production_order_id,
    material_id,
    material_name,
    material_sku,
    quantity_required
  )
  select
    p_business_id,
    v_order.id,
    material.id,
    material.name,
    material.sku,
    item.quantity_per_unit * p_quantity
  from public.bom_items as item
  join public.products as material
    on material.id = item.material_id
    and material.business_id = p_business_id
  where item.bom_id = v_bom.id;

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
      quantity_produced = v_order.quantity_to_produce,
      completed_at = now()
    where id = v_order.id
    returning * into v_order;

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

create or replace function public.get_manufacturing_dashboard_overview(p_business_id uuid)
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
    'totalProducts', (
      select count(*)::integer from public.products where business_id = p_business_id
    ),
    'rawMaterialCount', (
      select count(*)::integer from public.products
      where business_id = p_business_id and item_type in ('raw_material', 'component')
    ),
    'finishedGoodCount', (
      select count(*)::integer from public.products
      where business_id = p_business_id and item_type = 'finished_good'
    ),
    'plannedOrders', (
      select count(*)::integer from public.production_orders
      where business_id = p_business_id and status = 'planned'
    ),
    'activeOrders', (
      select count(*)::integer from public.production_orders
      where business_id = p_business_id and status = 'in_progress'
    ),
    'completedOrders', (
      select count(*)::integer from public.production_orders
      where business_id = p_business_id and status = 'completed'
    ),
    'overdueOrders', (
      select count(*)::integer from public.production_orders
      where business_id = p_business_id
        and status in ('planned', 'in_progress')
        and deadline < v_today
    ),
    'totalUnitsProduced', (
      select coalesce(sum(quantity_produced), 0)::integer
      from public.production_orders
      where business_id = p_business_id and status = 'completed'
    ),
    'materialShortages', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'sku', p.sku,
            'availableStock', p.available_stock,
            'lowStockThreshold', p.low_stock_threshold
          )
          order by p.available_stock asc, p.name asc
        )
        from (
          select id, name, sku, available_stock, low_stock_threshold
          from public.products
          where business_id = p_business_id
            and item_type in ('raw_material', 'component')
            and available_stock <= low_stock_threshold
          order by available_stock asc, name asc
          limit 8
        ) as p
      ),
      '[]'::jsonb
    ),
    'activeProductionList', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', po.id,
            'orderNumber', po.order_number,
            'productName', po.product_name,
            'quantityToProduce', po.quantity_to_produce,
            'deadline', po.deadline,
            'status', po.status::text
          )
          order by po.deadline asc
        )
        from (
          select id, order_number, product_name, quantity_to_produce, deadline, status
          from public.production_orders
          where business_id = p_business_id
            and status in ('planned', 'in_progress')
          order by deadline asc
          limit 6
        ) as po
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end;
$$;

create or replace function public.get_manufacturing_assistant_context(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  return public.get_manufacturing_dashboard_overview(p_business_id);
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

revoke all on function public.save_bill_of_materials(uuid, uuid, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.create_production_order(uuid, uuid, integer, date, uuid, text)
  from public, anon, authenticated;
revoke all on function public.transition_production_order(uuid, uuid, public.production_status)
  from public, anon, authenticated;
revoke all on function public.get_manufacturing_dashboard_overview(uuid)
  from public, anon, authenticated;
revoke all on function public.get_manufacturing_assistant_context(uuid)
  from public, anon, authenticated;

grant execute on function public.save_bill_of_materials(uuid, uuid, text, jsonb)
  to authenticated;
grant execute on function public.create_production_order(uuid, uuid, integer, date, uuid, text)
  to authenticated;
grant execute on function public.transition_production_order(uuid, uuid, public.production_status)
  to authenticated;
grant execute on function public.get_manufacturing_dashboard_overview(uuid)
  to authenticated;
grant execute on function public.get_manufacturing_assistant_context(uuid)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('bom', false, array['products', 'inventory']),
  ('production', false, array['products', 'inventory', 'bom'])
on conflict (module_key) do nothing;

update public.industry_templates
set description =
  'For manufacturers and production workshops. Includes products & raw materials, inventory ledger, Bill of Materials (BOM), production orders, and AI Command Center.'
where industry_key = 'manufacturing';

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('manufacturing', 'bom', true, true),
  ('manufacturing', 'production', true, true)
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
