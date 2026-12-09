create or replace function public.get_business_assistant_context(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_name text;
  v_business_type public.business_type;
  v_today date := current_date;
  v_month_start date := date_trunc('month', current_date)::date;
  v_month_summary jsonb;
  v_sales_trend jsonb;
  v_inventory_summary jsonb;
  v_order_statuses jsonb;
  v_low_stock jsonb;
  v_top_customers jsonb;
  v_top_products jsonb;
  v_recent_orders jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  select business.name, business.business_type
  into v_business_name, v_business_type
  from public.businesses as business
  where business.id = p_business_id;

  if not found then
    raise exception 'Business not found.' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'periodStart', v_month_start,
    'periodThrough', v_today,
    'nonCancelledOrders', count(*)::integer,
    'orderedRevenue', coalesce(sum(order_record.total_amount), 0),
    'collectedRevenue', coalesce(sum(order_record.amount_paid), 0),
    'outstandingBalance',
      coalesce(sum(order_record.total_amount - order_record.amount_paid), 0)
  )
  into v_month_summary
  from public.orders as order_record
  where order_record.business_id = p_business_id
    and order_record.order_date >= v_month_start
    and order_record.order_date <= v_today
    and order_record.status <> 'cancelled';

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'month', to_char(monthly.month_start, 'YYYY-MM'),
        'nonCancelledOrders', monthly.order_count,
        'orderedRevenue', monthly.ordered_revenue,
        'collectedRevenue', monthly.collected_revenue
      )
      order by monthly.month_start
    ),
    '[]'::jsonb
  )
  into v_sales_trend
  from (
    select
      generated.month_start::date as month_start,
      count(order_record.id)::integer as order_count,
      coalesce(sum(order_record.total_amount), 0) as ordered_revenue,
      coalesce(sum(order_record.amount_paid), 0) as collected_revenue
    from generate_series(
      v_month_start::timestamp - interval '5 months',
      v_month_start::timestamp,
      interval '1 month'
    ) as generated(month_start)
    left join public.orders as order_record
      on order_record.business_id = p_business_id
      and order_record.order_date >= generated.month_start::date
      and order_record.order_date <
        (generated.month_start + interval '1 month')::date
      and order_record.order_date <= v_today
      and order_record.status <> 'cancelled'
    group by generated.month_start
  ) as monthly;

  select jsonb_build_object(
    'productCount', count(*)::integer,
    'totalStockUnits', coalesce(sum(product.available_stock), 0),
    'inventoryValueAtCost',
      coalesce(sum(product.available_stock * product.cost_price), 0),
    'lowStockCount', count(*) filter (
      where product.available_stock > 0
        and product.available_stock <= product.low_stock_threshold
    )::integer,
    'outOfStockCount', count(*) filter (
      where product.available_stock = 0
    )::integer
  )
  into v_inventory_summary
  from public.products as product
  where product.business_id = p_business_id;

  select coalesce(
    jsonb_object_agg(status_counts.status, status_counts.order_count),
    '{}'::jsonb
  )
  into v_order_statuses
  from (
    select
      order_record.status::text as status,
      count(*)::integer as order_count
    from public.orders as order_record
    where order_record.business_id = p_business_id
    group by order_record.status
  ) as status_counts;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', low_product.name,
        'sku', low_product.sku,
        'category', low_product.category,
        'availableStock', low_product.available_stock,
        'lowStockThreshold', low_product.low_stock_threshold,
        'status',
          case
            when low_product.available_stock = 0 then 'out_of_stock'
            else 'low_stock'
          end
      )
      order by low_product.available_stock, low_product.name
    ),
    '[]'::jsonb
  )
  into v_low_stock
  from (
    select
      product.name,
      product.sku,
      product.category,
      product.available_stock,
      product.low_stock_threshold
    from public.products as product
    where product.business_id = p_business_id
      and (
        product.available_stock = 0
        or (
          product.available_stock > 0
          and product.available_stock <= product.low_stock_threshold
        )
      )
    order by product.available_stock, product.name
    limit 25
  ) as low_product;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', ranked_customers.name,
        'orderCount', ranked_customers.order_count,
        'orderedRevenue', ranked_customers.ordered_revenue,
        'collectedRevenue', ranked_customers.collected_revenue
      )
      order by ranked_customers.collected_revenue desc,
        ranked_customers.order_count desc,
        ranked_customers.name
    ),
    '[]'::jsonb
  )
  into v_top_customers
  from (
    select
      customer.name,
      count(order_record.id)::integer as order_count,
      coalesce(sum(order_record.total_amount), 0) as ordered_revenue,
      coalesce(sum(order_record.amount_paid), 0) as collected_revenue
    from public.orders as order_record
    join public.customers as customer
      on customer.id = order_record.customer_id
      and customer.business_id = order_record.business_id
    where order_record.business_id = p_business_id
      and order_record.status <> 'cancelled'
    group by customer.id, customer.name
    order by collected_revenue desc, order_count desc, customer.name
    limit 5
  ) as ranked_customers;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', ranked_products.product_name,
        'sku', ranked_products.product_sku,
        'unitsSold', ranked_products.units_sold,
        'orderCount', ranked_products.order_count,
        'orderedRevenue', ranked_products.ordered_revenue
      )
      order by ranked_products.units_sold desc,
        ranked_products.ordered_revenue desc,
        ranked_products.product_name
    ),
    '[]'::jsonb
  )
  into v_top_products
  from (
    select
      item.product_name,
      item.product_sku,
      sum(item.quantity) as units_sold,
      count(distinct item.order_id)::integer as order_count,
      coalesce(sum(item.line_total), 0) as ordered_revenue
    from public.order_items as item
    join public.orders as order_record
      on order_record.id = item.order_id
      and order_record.business_id = item.business_id
    where item.business_id = p_business_id
      and order_record.status <> 'cancelled'
    group by item.product_name, item.product_sku
    order by units_sold desc, ordered_revenue desc, item.product_name
    limit 5
  ) as ranked_products;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'orderNumber', recent_order.order_number,
        'customer', recent_order.customer_name,
        'orderDate', recent_order.order_date,
        'status', recent_order.status::text,
        'paymentStatus', recent_order.payment_status::text,
        'totalAmount', recent_order.total_amount,
        'amountPaid', recent_order.amount_paid
      )
      order by recent_order.created_at desc
    ),
    '[]'::jsonb
  )
  into v_recent_orders
  from (
    select
      order_record.order_number,
      order_record.customer_name,
      order_record.order_date,
      order_record.status,
      order_record.payment_status,
      order_record.total_amount,
      order_record.amount_paid,
      order_record.created_at
    from public.orders as order_record
    where order_record.business_id = p_business_id
    order by order_record.created_at desc
    limit 10
  ) as recent_order;

  return jsonb_build_object(
    'business', jsonb_build_object(
      'name', v_business_name,
      'type', v_business_type::text
    ),
    'asOfDate', v_today,
    'currency', 'USD',
    'currentMonth', v_month_summary,
    'sixMonthSalesTrend', v_sales_trend,
    'inventorySummary', v_inventory_summary,
    'orderStatuses', v_order_statuses,
    'lowStockProducts', v_low_stock,
    'topCustomersByCollectedRevenue', v_top_customers,
    'topProductsByUnitsSold', v_top_products,
    'recentOrders', v_recent_orders
  );
end;
$$;

revoke all on function public.get_business_assistant_context(uuid)
  from public, anon, authenticated;
grant execute on function public.get_business_assistant_context(uuid)
  to authenticated;
