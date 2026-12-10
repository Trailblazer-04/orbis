-- E-commerce Payment Gateway Integration (Razorpay + Sandbox, Transactions, Webhooks, Refunds)

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'payment_gateway_provider'
  ) then
    create type public.payment_gateway_provider as enum (
      'sandbox',
      'razorpay'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'payment_transaction_status'
  ) then
    create type public.payment_transaction_status as enum (
      'pending',
      'succeeded',
      'failed',
      'refunded',
      'partially_refunded'
    );
  end if;
end;
$$;

create sequence if not exists public.payment_txn_seq start with 10001 increment by 1;

create table if not exists public.payment_gateway_configs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses (id) on delete cascade,
  provider public.payment_gateway_provider not null default 'sandbox',
  is_enabled boolean not null default true,
  currency text not null default 'USD' check (length(trim(currency)) = 3),
  sandbox_mode boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_payment_gateway_configs_updated_at on public.payment_gateway_configs;
create trigger set_payment_gateway_configs_updated_at
before update on public.payment_gateway_configs
for each row execute function public.set_updated_at();

alter table public.payment_gateway_configs enable row level security;

drop policy if exists "Business members can view payment gateway configs" on public.payment_gateway_configs;
create policy "Business members can view payment gateway configs"
on public.payment_gateway_configs
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert payment gateway configs" on public.payment_gateway_configs;
create policy "Business admins can insert payment gateway configs"
on public.payment_gateway_configs
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update payment gateway configs" on public.payment_gateway_configs;
create policy "Business admins can update payment gateway configs"
on public.payment_gateway_configs
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

revoke all on table public.payment_gateway_configs from anon, authenticated;
grant select, insert, update on table public.payment_gateway_configs to authenticated;

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  transaction_number text not null unique default ('TXN-' || nextval('public.payment_txn_seq')::text),
  order_id uuid not null,
  customer_id uuid,
  provider public.payment_gateway_provider not null default 'sandbox',
  provider_reference text,
  idempotency_key text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  refunded_amount numeric(12, 2) not null default 0 check (refunded_amount >= 0),
  currency text not null default 'USD',
  status public.payment_transaction_status not null default 'pending',
  failure_reason text check (failure_reason is null or length(failure_reason) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  failed_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_transactions_business_order_fkey
    foreign key (business_id, order_id)
    references public.orders (business_id, id)
    on delete cascade,
  constraint payment_transactions_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete set null,
  constraint payment_transactions_unique_idempotency unique (business_id, idempotency_key)
);

create unique index if not exists payment_transactions_provider_ref_idx
  on public.payment_transactions (provider, provider_reference)
  where provider_reference is not null;

create index if not exists payment_transactions_business_created_idx
  on public.payment_transactions (business_id, created_at desc);

drop trigger if exists set_payment_transactions_updated_at on public.payment_transactions;
create trigger set_payment_transactions_updated_at
before update on public.payment_transactions
for each row execute function public.set_updated_at();

alter table public.payment_transactions enable row level security;

drop policy if exists "Business members can view payment transactions" on public.payment_transactions;
create policy "Business members can view payment transactions"
on public.payment_transactions
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.payment_transactions from anon, authenticated;
grant select on table public.payment_transactions to authenticated;

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses (id) on delete cascade,
  provider public.payment_gateway_provider not null,
  provider_event_id text not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now(),
  constraint payment_webhook_events_unique_event unique (provider, provider_event_id)
);

alter table public.payment_webhook_events enable row level security;

drop policy if exists "Business members can view payment webhook events" on public.payment_webhook_events;
create policy "Business members can view payment webhook events"
on public.payment_webhook_events
for select
to authenticated
using (business_id is not null and (select public.is_business_member(business_id)));

revoke all on table public.payment_webhook_events from anon, authenticated;
grant select on table public.payment_webhook_events to authenticated;

create or replace function public.record_payment_transaction_status(
  p_business_id uuid,
  p_transaction_id uuid,
  p_next_status public.payment_transaction_status,
  p_provider_reference text default null,
  p_failure_reason text default null,
  p_refund_amount numeric default null,
  p_event_id text default null,
  p_event_type text default null
)
returns public.payment_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txn public.payment_transactions%rowtype;
  v_order public.orders%rowtype;
  v_now timestamptz := now();
  v_new_refunded numeric(12, 2);
  v_effective_paid numeric(12, 2);
  v_caller_role text := coalesce((select auth.role()), '');
begin
  if v_caller_role <> 'service_role' and not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage payment transactions.'
      using errcode = '42501';
  end if;

  select *
  into v_txn
  from public.payment_transactions
  where id = p_transaction_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Payment transaction not found.' using errcode = 'P0002';
  end if;

  -- Prevent duplicate webhook event processing
  if nullif(trim(coalesce(p_event_id, '')), '') is not null then
    if exists (
      select 1
      from public.payment_webhook_events
      where provider = v_txn.provider
        and provider_event_id = trim(p_event_id)
    ) then
      return v_txn;
    end if;

    insert into public.payment_webhook_events (
      business_id,
      provider,
      provider_event_id,
      event_type,
      payload
    )
    values (
      p_business_id,
      v_txn.provider,
      trim(p_event_id),
      coalesce(nullif(trim(coalesce(p_event_type, '')), ''), p_next_status::text),
      jsonb_build_object(
        'transaction_id', v_txn.id,
        'order_id', v_txn.order_id,
        'status', p_next_status
      )
    )
    on conflict (provider, provider_event_id) do nothing;
  end if;

  select *
  into v_order
  from public.orders
  where id = v_txn.order_id
    and business_id = p_business_id
  for update;

  if p_next_status = 'succeeded' then
    update public.payment_transactions
    set
      status = 'succeeded',
      provider_reference = coalesce(nullif(trim(coalesce(p_provider_reference, '')), ''), provider_reference),
      failure_reason = null,
      paid_at = coalesce(paid_at, v_now)
    where id = v_txn.id
    returning * into v_txn;

    update public.orders
    set
      amount_paid = least(total_amount, greatest(amount_paid, v_txn.amount)),
      payment_status = case
        when least(total_amount, greatest(amount_paid, v_txn.amount)) >= total_amount then 'paid'::public.payment_status
        when least(total_amount, greatest(amount_paid, v_txn.amount)) > 0 then 'partially_paid'::public.payment_status
        else 'unpaid'::public.payment_status
      end,
      status = case when status = 'pending' then 'confirmed'::public.order_status else status end
    where id = v_order.id
      and business_id = p_business_id;
  elsif p_next_status = 'failed' then
    update public.payment_transactions
    set
      status = 'failed',
      provider_reference = coalesce(nullif(trim(coalesce(p_provider_reference, '')), ''), provider_reference),
      failure_reason = coalesce(nullif(trim(coalesce(p_failure_reason, '')), ''), 'Payment declined or cancelled.'),
      failed_at = coalesce(failed_at, v_now)
    where id = v_txn.id
    returning * into v_txn;

    if v_order.amount_paid <= 0 then
      update public.orders
      set payment_status = 'unpaid'
      where id = v_order.id
        and business_id = p_business_id;
    end if;
  elsif p_next_status in ('refunded', 'partially_refunded') then
    v_new_refunded := least(
      v_txn.amount,
      v_txn.refunded_amount + greatest(0, coalesce(p_refund_amount, v_txn.amount - v_txn.refunded_amount))
    );
    v_effective_paid := greatest(0, v_txn.amount - v_new_refunded);

    update public.payment_transactions
    set
      status = case when v_new_refunded >= v_txn.amount then 'refunded'::public.payment_transaction_status else 'partially_refunded'::public.payment_transaction_status end,
      refunded_amount = v_new_refunded,
      refunded_at = v_now
    where id = v_txn.id
    returning * into v_txn;

    update public.orders
    set
      amount_paid = v_effective_paid,
      payment_status = case
        when v_effective_paid >= total_amount and total_amount > 0 then 'paid'::public.payment_status
        when v_effective_paid > 0 then 'partially_paid'::public.payment_status
        else 'unpaid'::public.payment_status
      end
    where id = v_order.id
      and business_id = p_business_id;
  end if;

  return v_txn;
end;
$$;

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
  v_gateway public.payment_gateway_configs%rowtype;
  v_existing_order public.orders%rowtype;
  v_existing_txn public.payment_transactions%rowtype;
  v_customer_id uuid;
  v_order public.orders%rowtype;
  v_txn public.payment_transactions%rowtype;
  v_item record;
  v_product public.products%rowtype;
  v_subtotal numeric(12, 2) := 0;
  v_shipping numeric(12, 2) := greatest(0, round(coalesce(p_shipping_cost, 0), 2));
  v_total numeric(12, 2) := 0;
  v_provider public.payment_gateway_provider := 'sandbox';
  v_currency text := 'USD';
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

  select *
  into v_gateway
  from public.payment_gateway_configs
  where business_id = v_store.business_id;

  if found and v_gateway.is_enabled then
    v_provider := v_gateway.provider;
    v_currency := v_gateway.currency;
  end if;

  -- Idempotency check to prevent duplicate order and transaction creation
  select *
  into v_existing_order
  from public.orders
  where business_id = v_store.business_id
    and checkout_idempotency_key = trim(p_idempotency_key);

  if found then
    select *
    into v_existing_txn
    from public.payment_transactions
    where business_id = v_store.business_id
      and order_id = v_existing_order.id
    order by created_at desc
    limit 1;

    return jsonb_build_object(
      'orderId', v_existing_order.id,
      'orderNumber', v_existing_order.order_number,
      'totalAmount', v_existing_order.total_amount,
      'paymentStatus', v_existing_order.payment_status,
      'status', v_existing_order.status,
      'transactionId', v_existing_txn.id,
      'transactionNumber', v_existing_txn.transaction_number,
      'provider', coalesce(v_existing_txn.provider, v_provider),
      'currency', v_currency,
      'duplicatePrevented', true
    );
  end if;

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

  if v_store.free_shipping_threshold is not null and v_subtotal >= v_store.free_shipping_threshold then
    v_shipping := 0;
  end if;

  v_total := round(v_subtotal + v_shipping, 2);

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
    0,
    'pending'::public.order_status,
    'unpaid'::public.payment_status,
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

  if p_payment_mode = 'pay_now' then
    insert into public.payment_transactions (
      business_id,
      order_id,
      customer_id,
      provider,
      idempotency_key,
      amount,
      currency,
      status
    )
    values (
      v_store.business_id,
      v_order.id,
      v_customer_id,
      v_provider,
      trim(p_idempotency_key),
      v_total,
      v_currency,
      'pending'
    )
    returning * into v_txn;
  end if;

  return jsonb_build_object(
    'orderId', v_order.id,
    'orderNumber', v_order.order_number,
    'businessId', v_store.business_id,
    'totalAmount', v_order.total_amount,
    'paymentStatus', v_order.payment_status,
    'status', v_order.status,
    'transactionId', v_txn.id,
    'transactionNumber', v_txn.transaction_number,
    'provider', v_provider,
    'currency', v_currency,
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

  delete from public.payment_webhook_events where business_id = p_business_id;
  delete from public.payment_transactions where business_id = p_business_id;
  delete from public.payment_gateway_configs where business_id = p_business_id;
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

revoke all on function public.record_payment_transaction_status(uuid, uuid, public.payment_transaction_status, text, text, numeric, text, text)
  from public, anon, authenticated;
grant execute on function public.record_payment_transaction_status(uuid, uuid, public.payment_transaction_status, text, text, numeric, text, text)
  to authenticated, service_role;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('payments', false, array['orders', 'customers'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('ecommerce', 'payments', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'payments'
from public.businesses as business
where business.industry_key = 'ecommerce'
on conflict (business_id, module_key) do nothing;
