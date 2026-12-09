create type public.order_status as enum (
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled'
);

create type public.payment_status as enum (
  'paid',
  'unpaid',
  'partially_paid'
);

create sequence public.order_number_seq start with 100001;

alter table public.customers
  add constraint customers_business_id_id_key unique (business_id, id);

alter table public.products
  add constraint products_business_id_id_key unique (business_id, id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_number text not null unique
    default ('ORB-' || nextval('public.order_number_seq')::text),
  customer_id uuid not null,
  customer_name text not null,
  customer_email text,
  customer_phone text,
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount_amount numeric(12, 2) not null default 0
    check (discount_amount >= 0 and discount_amount <= subtotal),
  total_amount numeric(12, 2) not null
    check (total_amount = subtotal - discount_amount),
  amount_paid numeric(12, 2) not null default 0
    check (amount_paid >= 0 and amount_paid <= total_amount),
  status public.order_status not null default 'pending',
  payment_status public.payment_status not null default 'unpaid',
  order_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete no action,
  constraint orders_customer_snapshot_length_check
    check (
      length(trim(customer_name)) between 2 and 120
      and (customer_email is null or length(customer_email) <= 254)
      and (customer_phone is null or length(customer_phone) <= 30)
    ),
  constraint orders_business_id_id_key unique (business_id, id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  product_sku text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(14, 2) not null
    check (line_total = unit_price * quantity),
  constraint order_items_business_order_fkey
    foreign key (business_id, order_id)
    references public.orders (business_id, id)
    on delete cascade,
  constraint order_items_business_product_fkey
    foreign key (business_id, product_id)
    references public.products (business_id, id)
    on delete no action
);

create index orders_business_order_date_idx
  on public.orders (business_id, order_date desc);

create index orders_business_customer_idx
  on public.orders (business_id, customer_id);

create index orders_business_status_idx
  on public.orders (business_id, status, payment_status);

create index order_items_order_id_idx
  on public.order_items (business_id, order_id);

create trigger set_orders_updated_at
before update on public.orders
for each row execute function public.set_updated_at();

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "Business members can view their orders"
on public.orders
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business members can view their order items"
on public.order_items
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.orders from anon, authenticated;
revoke all on table public.order_items from anon, authenticated;
grant select on table public.orders, public.order_items to authenticated;
revoke all on sequence public.order_number_seq from public, anon, authenticated;

create function public.refresh_customer_order_metrics(
  p_business_id uuid,
  p_customer_id uuid
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.customers as customer
  set
    total_orders = (
      select count(*)::integer
      from public.orders as customer_order
      where customer_order.business_id = p_business_id
        and customer_order.customer_id = p_customer_id
        and customer_order.status <> 'cancelled'
    ),
    total_spending = (
      select coalesce(sum(customer_order.total_amount), 0)
      from public.orders as customer_order
      where customer_order.business_id = p_business_id
        and customer_order.customer_id = p_customer_id
        and customer_order.status <> 'cancelled'
    )
  where customer.business_id = p_business_id
    and customer.id = p_customer_id;
$$;

create function public.sync_customer_order_metrics()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and (
      old.customer_id is distinct from new.customer_id
      or old.business_id is distinct from new.business_id
    )
  then
    perform public.refresh_customer_order_metrics(old.business_id, old.customer_id);
  end if;

  perform public.refresh_customer_order_metrics(new.business_id, new.customer_id);
  return new;
end;
$$;

create trigger sync_customer_order_metrics
after insert or update of customer_id, business_id, total_amount, status
on public.orders
for each row execute function public.sync_customer_order_metrics();

create function public.save_order(
  p_business_id uuid,
  p_order_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_discount_amount numeric,
  p_amount_paid numeric,
  p_order_date date
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers%rowtype;
  v_order public.orders%rowtype;
  v_existing public.orders%rowtype;
  v_product record;
  v_requested record;
  v_requested_count integer;
  v_distinct_count integer;
  v_found_count integer := 0;
  v_subtotal numeric(12, 2) := 0;
  v_total numeric(12, 2);
  v_payment_status public.payment_status;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage orders.'
      using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be provided as a list.';
  end if;

  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Add between 1 and 50 products to the order.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as entry(value)
    where jsonb_typeof(entry.value) <> 'object'
  ) then
    raise exception 'Each order item must be a product and quantity pair.';
  end if;

  if p_discount_amount is null or p_discount_amount < 0
    or p_amount_paid is null or p_amount_paid < 0
    or p_order_date is null
  then
    raise exception 'Enter valid discount, payment, and order date values.';
  end if;

  if p_discount_amount <> round(p_discount_amount, 2)
    or p_amount_paid <> round(p_amount_paid, 2)
  then
    raise exception 'Discount and payment values can have no more than 2 decimals.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
    where entry.product_id is null or entry.quantity is null or entry.quantity < 1
  ) then
    raise exception 'Each order item needs a product and a positive quantity.';
  end if;

  select count(*)::integer, count(distinct entry.product_id)::integer
  into v_requested_count, v_distinct_count
  from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer);

  if v_requested_count <> v_distinct_count then
    raise exception 'A product can only appear once in an order.';
  end if;

  if p_order_id is not null then
    select *
    into v_existing
    from public.orders as existing_order
    where existing_order.id = p_order_id
      and existing_order.business_id = p_business_id
    for update;

    if not found then
      raise exception 'Order not found.' using errcode = 'P0002';
    end if;

    if v_existing.status <> 'pending' then
      raise exception 'Only pending orders can be edited.';
    end if;
  end if;

  select *
  into v_customer
  from public.customers as customer
  where customer.id = p_customer_id
    and customer.business_id = p_business_id;

  if not found then
    raise exception 'Choose a customer in this business.';
  end if;

  for v_product in
    select product.id
    from public.products as product
    where product.business_id = p_business_id
      and product.id in (
        select entry.product_id
        from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
      )
    order by product.id
    for update
  loop
    v_found_count := v_found_count + 1;
  end loop;

  if v_found_count <> v_requested_count then
    raise exception 'One or more products are not available in this business.';
  end if;

  for v_requested in
    select
      entry.product_id,
      sum(entry.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
    group by entry.product_id
  loop
    select *
    into v_product
    from public.products as product
    where product.id = v_requested.product_id
      and product.business_id = p_business_id;

    if not found then
      raise exception 'A selected product is no longer available.';
    end if;

    if not v_product.is_active then
      raise exception 'A selected product is no longer available.';
    end if;

    if v_product.available_stock < v_requested.quantity then
      raise exception 'Insufficient stock for product "%". Available: %, requested: %.',
        v_product.name, v_product.available_stock, v_requested.quantity;
    end if;

    v_subtotal := v_subtotal + (v_product.selling_price * v_requested.quantity);
  end loop;

  if p_discount_amount > v_subtotal then
    raise exception 'Discount cannot be greater than the order subtotal.';
  end if;

  v_total := v_subtotal - p_discount_amount;
  if p_amount_paid > v_total then
    raise exception 'Amount paid cannot exceed the order total.';
  end if;

  if v_total = 0 or p_amount_paid = v_total then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  if p_order_id is null then
    insert into public.orders (
      business_id,
      customer_id,
      customer_name,
      customer_email,
      customer_phone,
      subtotal,
      discount_amount,
      total_amount,
      amount_paid,
      payment_status,
      order_date
    )
    values (
      p_business_id,
      v_customer.id,
      v_customer.name,
      v_customer.email,
      v_customer.phone,
      v_subtotal,
      p_discount_amount,
      v_total,
      p_amount_paid,
      v_payment_status,
      p_order_date
    )
    returning * into v_order;
  else
    update public.orders
    set
      customer_id = v_customer.id,
      customer_name = v_customer.name,
      customer_email = v_customer.email,
      customer_phone = v_customer.phone,
      subtotal = v_subtotal,
      discount_amount = p_discount_amount,
      total_amount = v_total,
      amount_paid = p_amount_paid,
      payment_status = v_payment_status,
      order_date = p_order_date
    where id = p_order_id
      and business_id = p_business_id
    returning * into v_order;

    delete from public.order_items
    where order_id = p_order_id
      and business_id = p_business_id;
  end if;

  insert into public.order_items (
    business_id,
    order_id,
    product_id,
    product_name,
    product_sku,
    quantity,
    unit_price,
    line_total
  )
  select
    p_business_id,
    v_order.id,
    product.id,
    product.name,
    product.sku,
    entry.quantity,
    product.selling_price,
    product.selling_price * entry.quantity
  from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
  join public.products as product
    on product.id = entry.product_id
    and product.business_id = p_business_id;

  return v_order;
end;
$$;

create function public.update_order_status(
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

revoke all on function public.refresh_customer_order_metrics(uuid, uuid) from public, anon, authenticated;
revoke all on function public.sync_customer_order_metrics() from public, anon, authenticated;
revoke all on function public.save_order(uuid, uuid, uuid, jsonb, numeric, numeric, date) from public, anon, authenticated;
revoke all on function public.update_order_status(uuid, uuid, public.order_status, numeric) from public, anon, authenticated;
grant execute on function public.save_order(uuid, uuid, uuid, jsonb, numeric, numeric, date) to authenticated;
grant execute on function public.update_order_status(uuid, uuid, public.order_status, numeric) to authenticated;
