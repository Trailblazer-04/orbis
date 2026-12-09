create function public.get_business_dashboard_overview(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    'currency', 'USD'
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_business_dashboard_overview(uuid)
  from public, anon, authenticated;
grant execute on function public.get_business_dashboard_overview(uuid)
  to authenticated;
