-- Online Storefront & Checkout Management for E-commerce

create table if not exists public.storefront_settings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses (id) on delete cascade,
  store_slug text not null unique check (store_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length(store_slug) between 3 and 60),
  store_name text not null check (length(trim(store_name)) between 2 and 120),
  tagline text check (tagline is null or length(tagline) <= 240),
  is_published boolean not null default false,
  support_email text check (support_email is null or length(trim(support_email)) <= 160),
  free_shipping_threshold numeric(12, 2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  shipping_options jsonb not null default '[{"id":"standard","label":"Standard Shipping","cost":5.00,"eta":"3-5 business days"},{"id":"express","label":"Express Shipping","cost":15.00,"eta":"1-2 business days"}]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_storefront_settings_updated_at on public.storefront_settings;
create trigger set_storefront_settings_updated_at
before update on public.storefront_settings
for each row execute function public.set_updated_at();

alter table public.storefront_settings enable row level security;

drop policy if exists "Business members can view storefront settings" on public.storefront_settings;
create policy "Business members can view storefront settings"
on public.storefront_settings
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert storefront settings" on public.storefront_settings;
create policy "Business admins can insert storefront settings"
on public.storefront_settings
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update storefront settings" on public.storefront_settings;
create policy "Business admins can update storefront settings"
on public.storefront_settings
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

revoke all on table public.storefront_settings from anon, authenticated;
grant select, insert, update on table public.storefront_settings to authenticated;

create table if not exists public.storefront_listings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  is_listed boolean not null default true,
  is_featured boolean not null default false,
  image_url text check (image_url is null or length(trim(image_url)) <= 500),
  store_description text check (store_description is null or length(store_description) <= 1000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint storefront_listings_unique_product unique (business_id, product_id),
  constraint storefront_listings_business_product_fkey
    foreign key (business_id, product_id)
    references public.products (business_id, id)
    on delete cascade
);

drop trigger if exists set_storefront_listings_updated_at on public.storefront_listings;
create trigger set_storefront_listings_updated_at
before update on public.storefront_listings
for each row execute function public.set_updated_at();

alter table public.storefront_listings enable row level security;

drop policy if exists "Business members can view storefront listings" on public.storefront_listings;
create policy "Business members can view storefront listings"
on public.storefront_listings
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert storefront listings" on public.storefront_listings;
create policy "Business admins can insert storefront listings"
on public.storefront_listings
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update storefront listings" on public.storefront_listings;
create policy "Business admins can update storefront listings"
on public.storefront_listings
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can delete storefront listings" on public.storefront_listings;
create policy "Business admins can delete storefront listings"
on public.storefront_listings
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.storefront_listings from anon, authenticated;
grant select, insert, update, delete on table public.storefront_listings to authenticated;

alter table public.orders
  add column if not exists checkout_idempotency_key text;

create unique index if not exists orders_business_idempotency_idx
  on public.orders (business_id, checkout_idempotency_key)
  where checkout_idempotency_key is not null;

create or replace function public.place_storefront_order(
  p_store_slug text,
  p_idempotency_key text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address text,
  p_shipping_method text,
  p_shipping_cost numeric,
  p_payment_mode text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.storefront_settings%rowtype;
  v_existing_order public.orders%rowtype;
  v_customer_id uuid;
  v_order public.orders%rowtype;
  v_item record;
  v_product public.products%rowtype;
  v_subtotal numeric(12, 2) := 0;
  v_shipping numeric(12, 2) := greatest(0, round(coalesce(p_shipping_cost, 0), 2));
  v_total numeric(12, 2) := 0;
  v_is_paid boolean := (p_payment_mode = 'pay_now');
begin
  if nullif(trim(coalesce(p_idempotency_key, '')), '') is null then
    raise exception 'Missing checkout idempotency key.' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Your cart is empty.' using errcode = '22023';
  end if;

  select *
  into v_store
  from public.storefront_settings
  where store_slug = lower(trim(p_store_slug))
    and is_published = true;

  if not found then
    raise exception 'This online store is unavailable.' using errcode = 'P0002';
  end if;

  -- Idempotency check to prevent duplicate order creation
  select *
  into v_existing_order
  from public.orders
  where business_id = v_store.business_id
    and checkout_idempotency_key = trim(p_idempotency_key);

  if found then
    return jsonb_build_object(
      'orderId', v_existing_order.id,
      'orderNumber', v_existing_order.order_number,
      'totalAmount', v_existing_order.total_amount,
      'paymentStatus', v_existing_order.payment_status,
      'status', v_existing_order.status,
      'duplicatePrevented', true
    );
  end if;

  -- Lock products in deterministic order and validate stock & listing
  for v_item in
    select
      entry.product_id,
      sum(entry.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
    where entry.product_id is not null and entry.quantity > 0
    group by entry.product_id
    order by entry.product_id
  loop
    select *
    into v_product
    from public.products
    where id = v_item.product_id
      and business_id = v_store.business_id
    for update;

    if not found or not v_product.is_active then
      raise exception 'One or more selected products are no longer available.'
        using errcode = 'P0002';
    end if;

    if exists (
      select 1
      from public.storefront_listings as sl
      where sl.business_id = v_store.business_id
        and sl.product_id = v_product.id
        and sl.is_listed = false
    ) then
      raise exception '"%" is not currently listed for online purchase.', v_product.name
        using errcode = '22023';
    end if;

    if v_product.available_stock < v_item.quantity then
      raise exception 'Insufficient stock for "%": % available, % requested.',
        v_product.name, v_product.available_stock, v_item.quantity
        using errcode = '22023';
    end if;

    v_subtotal := v_subtotal + (v_product.selling_price * v_item.quantity);
  end loop;

  if v_subtotal <= 0 and not exists (
    select 1 from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
    where entry.quantity > 0
  ) then
    raise exception 'Add at least one valid product to checkout.' using errcode = '22023';
  end if;

  if v_store.free_shipping_threshold is not null and v_subtotal >= v_store.free_shipping_threshold then
    v_shipping := 0;
  end if;

  v_total := round(v_subtotal + v_shipping, 2);

  -- Match existing customer by email in this business, or create a new customer
  if nullif(trim(coalesce(p_customer_email, '')), '') is not null then
    select id
    into v_customer_id
    from public.customers
    where business_id = v_store.business_id
      and lower(email) = lower(trim(p_customer_email))
    order by created_at asc
    limit 1;
  end if;

  if v_customer_id is null then
    insert into public.customers (
      business_id,
      name,
      email,
      phone
    )
    values (
      v_store.business_id,
      trim(p_customer_name),
      nullif(trim(coalesce(p_customer_email, '')), ''),
      nullif(trim(coalesce(p_customer_phone, '')), '')
    )
    returning id into v_customer_id;
  end if;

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
    status,
    payment_status,
    order_date,
    checkout_idempotency_key
  )
  values (
    v_store.business_id,
    v_customer_id,
    trim(p_customer_name),
    nullif(trim(coalesce(p_customer_email, '')), ''),
    nullif(trim(coalesce(p_customer_phone, '')), ''),
    v_subtotal,
    0,
    v_total,
    case when v_is_paid then v_total else 0 end,
    case when v_is_paid then 'confirmed'::public.order_status else 'pending'::public.order_status end,
    case when v_is_paid then 'paid'::public.payment_status else 'unpaid'::public.payment_status end,
    current_date,
    trim(p_idempotency_key)
  )
  returning * into v_order;

  for v_item in
    select
      entry.product_id,
      sum(entry.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
    where entry.product_id is not null and entry.quantity > 0
    group by entry.product_id
    order by entry.product_id
  loop
    select *
    into v_product
    from public.products
    where id = v_item.product_id
      and business_id = v_store.business_id;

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
    values (
      v_store.business_id,
      v_order.id,
      v_product.id,
      v_product.name,
      v_product.sku,
      v_item.quantity,
      v_product.selling_price,
      round(v_product.selling_price * v_item.quantity, 2)
    );

    perform set_config('orbis.inventory_movement_type', 'order_deduction', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Online storefront checkout ' || v_order.order_number || '.',
      true
    );
    perform set_config('orbis.inventory_order_id', v_order.id::text, true);

    update public.products
    set available_stock = available_stock - v_item.quantity
    where id = v_product.id
      and business_id = v_store.business_id;
  end loop;

  insert into public.order_shipments (
    business_id,
    order_id,
    carrier,
    shipping_method,
    shipping_address,
    shipping_cost,
    status
  )
  values (
    v_store.business_id,
    v_order.id,
    'Pending Assignment',
    coalesce(nullif(trim(p_shipping_method), ''), 'Standard'),
    trim(p_shipping_address),
    v_shipping,
    'unfulfilled'
  )
  on conflict (business_id, order_id) do nothing;

  return jsonb_build_object(
    'orderId', v_order.id,
    'orderNumber', v_order.order_number,
    'totalAmount', v_order.total_amount,
    'paymentStatus', v_order.payment_status,
    'status', v_order.status,
    'duplicatePrevented', false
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

  delete from public.storefront_listings where business_id = p_business_id;
  delete from public.storefront_settings where business_id = p_business_id;
  delete from public.order_return_items where business_id = p_business_id;
  delete from public.order_returns where business_id = p_business_id;
  delete from public.order_shipments where business_id = p_business_id;
  delete from public.restaurant_service_configs where business_id = p_business_id;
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

revoke all on function public.place_storefront_order(text, text, text, text, text, text, text, numeric, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.place_storefront_order(text, text, text, text, text, text, text, numeric, text, jsonb)
  to service_role;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('storefront', false, array['orders', 'products', 'inventory'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('ecommerce', 'storefront', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'storefront'
from public.businesses as business
where business.industry_key = 'ecommerce'
on conflict (business_id, module_key) do nothing;
