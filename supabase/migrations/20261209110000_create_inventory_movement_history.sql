create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  product_sku text not null,
  product_category text not null,
  movement_type text not null check (
    movement_type in (
      'opening_balance',
      'stock_received',
      'manual_adjustment',
      'order_deduction',
      'order_restoration'
    )
  ),
  previous_quantity integer not null check (previous_quantity >= 0),
  change_quantity integer not null check (change_quantity <> 0),
  updated_quantity integer not null check (
    updated_quantity >= 0
    and updated_quantity = previous_quantity + change_quantity
  ),
  reason text not null check (length(trim(reason)) between 1 and 500),
  order_id uuid references public.orders (id) on delete set null,
  order_number text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint inventory_movements_change_direction_check check (
    (movement_type in ('opening_balance', 'stock_received', 'order_restoration')
      and change_quantity > 0)
    or (movement_type = 'order_deduction' and change_quantity < 0)
    or movement_type = 'manual_adjustment'
  ),
  constraint inventory_movements_order_details_check check (
    (movement_type in ('order_deduction', 'order_restoration')
      and order_number is not null)
    or (movement_type not in ('order_deduction', 'order_restoration')
      and order_id is null
      and order_number is null)
  )
);

create index inventory_movements_business_created_idx
  on public.inventory_movements (business_id, created_at desc, id desc);

create index inventory_movements_business_product_idx
  on public.inventory_movements (business_id, product_id, created_at desc);

create index inventory_movements_business_type_idx
  on public.inventory_movements (business_id, movement_type, created_at desc);

alter table public.inventory_movements enable row level security;

create policy "Business members can view their inventory history"
on public.inventory_movements
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.inventory_movements from anon, authenticated;
grant select on table public.inventory_movements to authenticated;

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
  reason
)
select
  product.business_id,
  product.id,
  product.name,
  product.sku,
  product.category,
  'opening_balance',
  0,
  product.available_stock,
  product.available_stock,
  'Opening stock when inventory history was enabled.'
from public.products as product
where product.available_stock > 0;

create function public.capture_product_stock_movement()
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
      'order_restoration'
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

create trigger capture_product_stock_movement
after insert or update of available_stock on public.products
for each row execute function public.capture_product_stock_movement();

create function public.adjust_product_stock(
  p_business_id uuid,
  p_product_id uuid,
  p_change_quantity integer,
  p_movement_type text,
  p_reason text
)
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_new_quantity bigint;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can adjust inventory.'
      using errcode = '42501';
  end if;

  if p_change_quantity is null or p_change_quantity = 0 then
    raise exception 'Enter a stock change greater than zero.';
  end if;

  if p_movement_type is null
    or p_movement_type not in ('stock_received', 'manual_adjustment')
  then
    raise exception 'Choose a valid inventory adjustment type.';
  end if;
  if p_movement_type = 'stock_received' and p_change_quantity < 1 then
    raise exception 'Received stock must be a positive quantity.';
  end if;

  if p_reason is null or length(trim(p_reason)) < 3
    or length(trim(p_reason)) > 500
  then
    raise exception 'Enter a reason between 3 and 500 characters.';
  end if;

  select *
  into v_product
  from public.products as product
  where product.id = p_product_id
    and product.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Product not found in this business.';
  end if;

  v_new_quantity := v_product.available_stock::bigint + p_change_quantity;
  if v_new_quantity < 0 then
    raise exception 'This adjustment would make stock negative. Current stock: %.',
      v_product.available_stock;
  end if;
  if v_new_quantity > 2147483647 then
    raise exception 'This adjustment exceeds the maximum supported stock quantity.';
  end if;

  perform set_config('orbis.inventory_movement_type', p_movement_type, true);
  perform set_config('orbis.inventory_movement_reason', trim(p_reason), true);
  perform set_config('orbis.inventory_order_id', '', true);

  update public.products
  set available_stock = v_new_quantity::integer
  where id = p_product_id
    and business_id = p_business_id
  returning * into v_product;

  return v_product;
end;
$$;

create or replace function public.update_order_status(
  p_business_id uuid,
  p_order_id uuid,
  p_status public.order_status,
  p_amount_paid numeric
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_stock integer;
  v_payment_status public.payment_status;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage orders.'
      using errcode = '42501';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'Enter a valid amount paid.';
  end if;

  if p_amount_paid <> round(p_amount_paid, 2) then
    raise exception 'Amount paid can have no more than 2 decimals.';
  end if;

  select *
  into v_order
  from public.orders as existing_order
  where existing_order.id = p_order_id
    and existing_order.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if p_amount_paid > v_order.total_amount then
    raise exception 'Amount paid cannot exceed the order total.';
  end if;

  if p_status is distinct from v_order.status then
    if not (
      (v_order.status = 'pending' and p_status in ('confirmed', 'cancelled'))
      or (v_order.status = 'confirmed' and p_status in ('processing', 'cancelled'))
      or (v_order.status = 'processing' and p_status in ('shipped', 'cancelled'))
      or (v_order.status = 'shipped' and p_status = 'delivered')
    ) then
      raise exception 'That order status change is not allowed.';
    end if;
  end if;

  if v_order.status = 'pending' and p_status = 'confirmed' then
    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where business_id = p_business_id
        and order_id = p_order_id
      group by product_id
      order by product_id
    loop
      select available_stock
      into v_stock
      from public.products
      where business_id = p_business_id
        and id = v_item.product_id
      for update;

      if not found then
        raise exception 'A product in this order is no longer available.';
      end if;

      if v_stock < v_item.quantity then
        raise exception 'Insufficient stock to confirm this order. Available: %, requested: %.',
          v_stock, v_item.quantity;
      end if;
    end loop;

    perform set_config('orbis.inventory_movement_type', 'order_deduction', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Stock deducted when order ' || v_order.order_number || ' was confirmed.',
      true
    );
    perform set_config('orbis.inventory_order_id', v_order.id::text, true);

    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where business_id = p_business_id
        and order_id = p_order_id
      group by product_id
      order by product_id
    loop
      update public.products
      set available_stock = available_stock - v_item.quantity
      where business_id = p_business_id
        and id = v_item.product_id;
    end loop;
  elsif v_order.status in ('confirmed', 'processing')
    and p_status = 'cancelled'
  then
    perform set_config('orbis.inventory_movement_type', 'order_restoration', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Stock restored when order ' || v_order.order_number || ' was cancelled.',
      true
    );
    perform set_config('orbis.inventory_order_id', v_order.id::text, true);

    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where business_id = p_business_id
        and order_id = p_order_id
      group by product_id
      order by product_id
    loop
      update public.products
      set available_stock = available_stock + v_item.quantity
      where business_id = p_business_id
        and id = v_item.product_id;
    end loop;
  end if;

  if v_order.total_amount = 0 or p_amount_paid = v_order.total_amount then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  update public.orders
  set
    status = p_status,
    amount_paid = p_amount_paid,
    payment_status = v_payment_status
  where id = p_order_id
    and business_id = p_business_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.capture_product_stock_movement() from public, anon, authenticated;
revoke all on function public.adjust_product_stock(uuid, uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.update_order_status(uuid, uuid, public.order_status, numeric) from public, anon, authenticated;
grant execute on function public.adjust_product_stock(uuid, uuid, integer, text, text) to authenticated;
grant execute on function public.update_order_status(uuid, uuid, public.order_status, numeric) to authenticated;
