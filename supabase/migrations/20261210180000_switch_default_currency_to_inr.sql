-- Forward-only migration: switch default currency from USD to INR and $ to ₹ in core RPCs.

alter table public.payment_gateway_configs alter column currency set default 'INR';
alter table public.payment_transactions alter column currency set default 'INR';

update public.payment_gateway_configs set currency = 'INR' where currency = 'USD';
update public.payment_transactions set currency = 'INR' where currency = 'USD' and status = 'pending';

CREATE OR REPLACE FUNCTION public.create_order_return(p_business_id uuid, p_order_id uuid, p_reason text, p_refund_amount numeric, p_restock_inventory boolean, p_notes text, p_items jsonb)
 RETURNS order_returns
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order public.orders%rowtype;
  v_return public.order_returns%rowtype;
  v_already_refunded numeric(12, 2) := 0;
  v_requested_refund numeric(12, 2) := round(coalesce(p_refund_amount, 0), 2);
  v_item record;
  v_order_item public.order_items%rowtype;
  v_already_returned_qty integer := 0;
  v_remaining_qty integer := 0;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can create returns.'
      using errcode = '42501';
  end if;

  if v_requested_refund < 0 then
    raise exception 'Refund amount cannot be negative.' using errcode = '22023';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Cancelled orders cannot be returned.'
      using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Select at least one item to return.'
      using errcode = '22023';
  end if;

  select coalesce(sum(refund_amount), 0)
  into v_already_refunded
  from public.order_returns
  where business_id = p_business_id
    and order_id = v_order.id
    and status <> 'rejected';

  if (v_already_refunded + v_requested_refund) > v_order.total_amount then
    raise exception 'Total return refunds (₹%) exceed the order total (₹%).',
      round(v_already_refunded + v_requested_refund, 2),
      round(v_order.total_amount, 2)
      using errcode = '22023';
  end if;

  -- Validate cumulative returnable quantity per product before inserting
  for v_item in
    select
      entry.product_id,
      sum(entry.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
    where entry.product_id is not null and entry.quantity > 0
    group by entry.product_id
  loop
    select *
    into v_order_item
    from public.order_items
    where business_id = p_business_id
      and order_id = v_order.id
      and product_id = v_item.product_id
    limit 1;

    if not found then
      raise exception 'One or more selected items do not belong to this order.'
        using errcode = '22023';
    end if;

    select coalesce(sum(ori.quantity), 0)::integer
    into v_already_returned_qty
    from public.order_return_items as ori
    join public.order_returns as r
      on r.id = ori.return_id
      and r.business_id = ori.business_id
    where ori.business_id = p_business_id
      and r.order_id = v_order.id
      and r.status <> 'rejected'
      and ori.product_id = v_item.product_id;

    v_remaining_qty := greatest(0, v_order_item.quantity - v_already_returned_qty);
    if v_item.quantity > v_remaining_qty then
      raise exception 'Cannot return % units of "%": only % units remain returnable.',
        v_item.quantity, v_order_item.product_name, v_remaining_qty
        using errcode = '22023';
    end if;
  end loop;

  insert into public.order_returns (
    business_id,
    order_id,
    customer_id,
    reason,
    refund_amount,
    restock_inventory,
    notes
  )
  values (
    p_business_id,
    v_order.id,
    v_order.customer_id,
    trim(p_reason),
    v_requested_refund,
    coalesce(p_restock_inventory, true),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_return;

  insert into public.order_return_items (
    business_id,
    return_id,
    product_id,
    product_name,
    product_sku,
    quantity
  )
  select
    p_business_id,
    v_return.id,
    oi.product_id,
    oi.product_name,
    oi.product_sku,
    entry.quantity
  from (
    select
      raw_entry.product_id,
      sum(raw_entry.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as raw_entry(product_id uuid, quantity integer)
    where raw_entry.product_id is not null and raw_entry.quantity > 0
    group by raw_entry.product_id
  ) as entry
  join public.order_items as oi
    on oi.business_id = p_business_id
    and oi.order_id = v_order.id
    and oi.product_id = entry.product_id;

  if not exists (
    select 1 from public.order_return_items
    where return_id = v_return.id and business_id = p_business_id
  ) then
    raise exception 'None of the selected items belong to this order.'
      using errcode = '22023';
  end if;

  return v_return;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_dashboard_overview(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_month_start date := date_trunc('month', current_date)::date;
  v_today date := current_date;
  v_result jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'totalCustomers', (
      select count(*)::integer
      from public.customers as customer
      where customer.business_id = p_business_id
    ),
    'totalProducts', (
      select count(*)::integer
      from public.products as product
      where product.business_id = p_business_id
    ),
    'totalOrders', (
      select count(*)::integer
      from public.orders as order_record
      where order_record.business_id = p_business_id
    ),
    'totalRevenue', (
      select coalesce(sum(order_record.total_amount), 0)
      from public.orders as order_record
      where order_record.business_id = p_business_id
        and order_record.status <> 'cancelled'
    ),
    'currentMonthRevenue', (
      select coalesce(sum(order_record.total_amount), 0)
      from public.orders as order_record
      where order_record.business_id = p_business_id
        and order_record.status <> 'cancelled'
        and order_record.order_date >= v_month_start
        and order_record.order_date <= v_today
    ),
    'currentMonthCollectedRevenue', (
      select coalesce(sum(order_record.amount_paid), 0)
      from public.orders as order_record
      where order_record.business_id = p_business_id
        and order_record.status <> 'cancelled'
        and order_record.order_date >= v_month_start
        and order_record.order_date <= v_today
    ),
    'currentMonthOrders', (
      select count(*)::integer
      from public.orders as order_record
      where order_record.business_id = p_business_id
        and order_record.status <> 'cancelled'
        and order_record.order_date >= v_month_start
        and order_record.order_date <= v_today
    ),
    'totalStockUnits', (
      select coalesce(sum(product.available_stock), 0)
      from public.products as product
      where product.business_id = p_business_id
    ),
    'inventoryValueAtCost', (
      select coalesce(
        sum(product.available_stock * product.cost_price),
        0
      )
      from public.products as product
      where product.business_id = p_business_id
    ),
    'lowStockCount', (
      select count(*)::integer
      from public.products as product
      where product.business_id = p_business_id
        and product.is_active
        and product.available_stock > 0
        and product.available_stock <= product.low_stock_threshold
    ),
    'outOfStockCount', (
      select count(*)::integer
      from public.products as product
      where product.business_id = p_business_id
        and product.is_active
        and product.available_stock = 0
    ),
    'lowStockProducts', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', low_product.id,
            'name', low_product.name,
            'sku', low_product.sku,
            'availableStock', low_product.available_stock,
            'lowStockThreshold', low_product.low_stock_threshold,
            'status', case
              when low_product.available_stock = 0 then 'out_of_stock'
              else 'low_stock'
            end
          )
          order by low_product.available_stock, low_product.name
        )
        from (
          select
            product.id,
            product.name,
            product.sku,
            product.available_stock,
            product.low_stock_threshold
          from public.products as product
          where product.business_id = p_business_id
            and product.is_active
            and (
              product.available_stock = 0
              or (
                product.available_stock > 0
                and product.available_stock <= product.low_stock_threshold
              )
            )
          order by product.available_stock, product.name
          limit 8
        ) as low_product
      ),
      '[]'::jsonb
    ),
    'salesTrend', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'month', to_char(monthly.month_start, 'YYYY-MM'),
            'revenue', monthly.revenue,
            'orderCount', monthly.order_count
          )
          order by monthly.month_start
        )
        from (
          select
            generated.month_start::date as month_start,
            coalesce(sum(order_record.total_amount), 0) as revenue,
            count(order_record.id)::integer as order_count
          from generate_series(
            v_month_start::timestamp - interval '5 months',
            v_month_start::timestamp,
            interval '1 month'
          ) as generated(month_start)
          left join public.orders as order_record
            on order_record.business_id = p_business_id
            and order_record.status <> 'cancelled'
            and order_record.order_date >= generated.month_start::date
            and order_record.order_date <
              (generated.month_start + interval '1 month')::date
            and order_record.order_date <= v_today
          group by generated.month_start
        ) as monthly
      ),
      '[]'::jsonb
    ),
    'asOfDate', v_today,
    'currency', 'INR'
  )
  into v_result;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.place_storefront_order(p_store_slug text, p_idempotency_key text, p_customer_name text, p_customer_email text, p_customer_phone text, p_shipping_address text, p_shipping_method text, p_shipping_cost numeric, p_payment_mode text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_store public.storefront_settings%rowtype;
  v_gateway public.payment_gateway_configs%rowtype;
  v_gateway_found boolean := false;
  v_existing_order public.orders%rowtype;
  v_existing_txn public.payment_transactions%rowtype;
  v_customer_id uuid;
  v_order public.orders%rowtype;
  v_txn public.payment_transactions%rowtype;
  v_item record;
  v_product public.products%rowtype;
  v_subtotal numeric(12, 2) := 0;
  v_shipping numeric(12, 2) := 0;
  v_shipping_label text := 'Standard Shipping';
  v_matched_shipping record;
  v_total numeric(12, 2) := 0;
  v_provider public.payment_gateway_provider := 'sandbox';
  v_currency text := 'INR';
begin
  if nullif(trim(coalesce(p_idempotency_key, '')), '') is null then
    raise exception 'Missing checkout idempotency key.' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Your cart is empty.' using errcode = '22023';
  end if;

  if p_payment_mode not in ('pay_now', 'cash_on_delivery') then
    raise exception 'Choose a valid payment method.' using errcode = '22023';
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
  v_gateway_found := found;

  if p_payment_mode = 'pay_now' and v_gateway_found and not v_gateway.is_enabled then
    raise exception 'Online payments are currently disabled for this store. Choose Cash on Delivery.'
      using errcode = '22023';
  end if;

  if v_gateway_found and v_gateway.is_enabled then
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
      'businessId', v_store.business_id,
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

  -- Server-side shipping option & cost validation
  if v_store.shipping_options is not null
    and jsonb_typeof(v_store.shipping_options) = 'array'
    and jsonb_array_length(v_store.shipping_options) > 0
  then
    select opt.id, opt.label, opt.cost
    into v_matched_shipping
    from jsonb_to_recordset(v_store.shipping_options) as opt(id text, label text, cost numeric, eta text)
    where lower(trim(coalesce(opt.id, ''))) = lower(trim(coalesce(p_shipping_method, '')))
       or lower(trim(coalesce(opt.label, ''))) = lower(trim(coalesce(p_shipping_method, '')))
    limit 1;

    if not found then
      raise exception 'Choose a valid shipping option configured for this store.'
        using errcode = '22023';
    end if;

    v_shipping := greatest(0, round(coalesce(v_matched_shipping.cost, 0), 2));
    v_shipping_label := coalesce(nullif(trim(v_matched_shipping.label), ''), 'Standard Shipping');
  else
    v_shipping := greatest(0, round(coalesce(p_shipping_cost, 0), 2));
    v_shipping_label := coalesce(nullif(trim(p_shipping_method), ''), 'Standard Shipping');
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
    v_shipping_label,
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
$function$;

notify pgrst, 'reload schema';
