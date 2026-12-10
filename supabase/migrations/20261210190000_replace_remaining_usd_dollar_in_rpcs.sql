-- Forward-only migration: replace remaining USD / $ references with INR / ₹ in assistant & insight RPCs.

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
    'currency', 'INR',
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

create or replace function public.generate_core_business_insight_report(
  p_business_id uuid,
  p_scheduled_for date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_id uuid;
  v_current_month date := date_trunc('month', current_date)::date;
  v_is_service_business boolean := false;
  v_previous_revenue numeric(14, 2) := 0;
  v_recent_revenue numeric(14, 2) := 0;
  v_previous_collected numeric(14, 2) := 0;
  v_recent_collected numeric(14, 2) := 0;
  v_previous_bookings integer := 0;
  v_recent_bookings integer := 0;
  v_change_percent numeric(8, 2);
  v_inactive_customer_count integer := 0;
  v_total_recent_appts integer := 0;
  v_cancelled_recent_appts integer := 0;
  v_cancel_rate numeric(6, 2) := 0;
  v_top_service record;
  v_least_service record;
  v_active_service_count integer := 0;
  v_top_staff record;
  v_unassigned_upcoming integer := 0;
  v_best_seller record;
  v_product record;
  v_receipt_quantity bigint;
  v_result jsonb;
begin
  if coalesce((select auth.role()), '') = 'service_role' then
    if p_scheduled_for is null
      or p_scheduled_for <> (now() at time zone 'UTC')::date
    then
      raise exception 'Scheduled reports must use the current UTC date.'
        using errcode = '22023';
    end if;
  elsif p_scheduled_for is not null
    or not public.is_business_admin(p_business_id)
  then
    raise exception 'Only business owners and admins can generate insights.'
      using errcode = '42501';
  end if;

  select (
    exists (
      select 1
      from public.business_modules as bm
      where bm.business_id = p_business_id
        and bm.module_key in ('services', 'appointments')
    )
    and not exists (
      select 1
      from public.business_modules as bm
      where bm.business_id = p_business_id
        and bm.module_key = 'orders'
    )
  )
  into v_is_service_business;

  insert into public.business_insight_reports (
    business_id,
    created_by,
    scheduled_for
  )
  values (
    p_business_id,
    (select auth.uid()),
    p_scheduled_for
  )
  returning id into v_report_id;

  if v_is_service_business then
    select
      coalesce(sum(appointment.price) filter (
        where appointment.status = 'completed'
          and appointment.scheduled_date >= current_date - 59
          and appointment.scheduled_date < current_date - 29
      ), 0),
      coalesce(sum(appointment.price) filter (
        where appointment.status = 'completed'
          and appointment.scheduled_date >= current_date - 29
          and appointment.scheduled_date <= current_date
      ), 0),
      count(*) filter (
        where appointment.status not in ('cancelled', 'no_show')
          and appointment.scheduled_date >= current_date - 59
          and appointment.scheduled_date < current_date - 29
      )::integer,
      count(*) filter (
        where appointment.status not in ('cancelled', 'no_show')
          and appointment.scheduled_date >= current_date - 29
          and appointment.scheduled_date <= current_date
      )::integer
    into
      v_previous_revenue,
      v_recent_revenue,
      v_previous_bookings,
      v_recent_bookings
    from public.appointments as appointment
    where appointment.business_id = p_business_id;

    if v_previous_revenue > 0 and v_recent_revenue <> v_previous_revenue then
      v_change_percent := round(
        ((v_recent_revenue - v_previous_revenue) / v_previous_revenue) * 100,
        2
      );

      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        case when v_recent_revenue < v_previous_revenue
          then 'booking_trend_decline' else 'booking_trend_growth' end,
        case when v_recent_revenue < v_previous_revenue
          then 'high' else 'positive' end,
        case when v_recent_revenue < v_previous_revenue
          then 'Completed service revenue declined over the last 30 days'
          else 'Completed service revenue grew over the last 30 days' end,
        format(
          'Completed service revenue in the last 30 days was %s across %s active bookings, compared with %s across %s active bookings in the preceding 30 days (%s%%).',
          to_char(v_recent_revenue, 'FM999,999,999,990.00'),
          v_recent_bookings,
          to_char(v_previous_revenue, 'FM999,999,999,990.00'),
          v_previous_bookings,
          to_char(abs(v_change_percent), 'FM999,990.00')
        ),
        jsonb_build_object(
          'currency', 'INR',
          'previous30DaysRevenue', v_previous_revenue,
          'recent30DaysRevenue', v_recent_revenue,
          'previous30DaysBookings', v_previous_bookings,
          'recent30DaysBookings', v_recent_bookings,
          'changePercent', v_change_percent,
          'asOfDate', current_date
        ),
        case when v_recent_revenue < v_previous_revenue
          then 'Review upcoming and cancelled appointments and follow up with repeat clients to fill open schedule slots.'
          else 'Keep capacity aligned with demand and consider promoting your highest-converting services.' end,
        'review_appointments',
        'Review appointment schedule',
        jsonb_build_object('href', '/dashboard/appointments')
      );
    end if;

    select
      count(*)::integer,
      count(*) filter (where appointment.status in ('cancelled', 'no_show'))::integer
    into v_total_recent_appts, v_cancelled_recent_appts
    from public.appointments as appointment
    where appointment.business_id = p_business_id
      and appointment.scheduled_date >= current_date - 59
      and appointment.scheduled_date <= current_date;

    if v_total_recent_appts >= 3 and v_cancelled_recent_appts > 0 then
      v_cancel_rate := round(
        (v_cancelled_recent_appts::numeric / v_total_recent_appts) * 100,
        1
      );
      if v_cancel_rate >= 20 then
        insert into public.business_insights (
          business_id, report_id, kind, priority, title, finding, evidence,
          recommendation, action_type, action_title, action_payload
        )
        values (
          p_business_id,
          v_report_id,
          'high_cancellation_rate',
          'high',
          'High appointment cancellation and no-show rate',
          format(
            '%s of %s appointments in the last 60 days (%s%%) were cancelled or marked as no-show.',
            v_cancelled_recent_appts,
            v_total_recent_appts,
            to_char(v_cancel_rate, 'FM990.0')
          ),
          jsonb_build_object(
            'cancelledOrNoShowCount', v_cancelled_recent_appts,
            'totalAppointments60Days', v_total_recent_appts,
            'ratePercent', v_cancel_rate,
            'asOfDate', current_date
          ),
          'Confirm pending appointments ahead of time and consider collecting partial deposits on high-demand slots.',
          'review_appointments',
          'Review cancelled & pending bookings',
          jsonb_build_object('href', '/dashboard/appointments')
        );
      end if;
    end if;

    select
      appointment.service_id,
      appointment.service_name,
      count(*)::integer as booking_count,
      coalesce(sum(appointment.price) filter (where appointment.status = 'completed'), 0) as completed_revenue
    into v_top_service
    from public.appointments as appointment
    where appointment.business_id = p_business_id
      and appointment.status not in ('cancelled', 'no_show')
      and appointment.scheduled_date >= current_date - 89
    group by appointment.service_id, appointment.service_name
    order by count(*) desc, completed_revenue desc, appointment.service_name
    limit 1;

    if found then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'top_service',
        'positive',
        format('%s is your most booked service', v_top_service.service_name),
        format(
          '%s received %s bookings and generated %s in completed revenue over the last 90 days.',
          v_top_service.service_name,
          v_top_service.booking_count,
          to_char(v_top_service.completed_revenue, 'FM999,999,999,990.00')
        ),
        jsonb_build_object(
          'serviceId', v_top_service.service_id,
          'serviceName', v_top_service.service_name,
          'bookingCount', v_top_service.booking_count,
          'completedRevenue', v_top_service.completed_revenue,
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Ensure enough staff availability is allocated for this service during peak booking windows.',
        'review_services',
        'Review service catalog',
        jsonb_build_object('href', '/dashboard/services')
      );
    end if;

    select count(*)::integer
    into v_active_service_count
    from public.services as service
    where service.business_id = p_business_id
      and service.is_active;

    if v_active_service_count >= 2 then
      select
        service.id,
        service.name,
        count(appointment.id)::integer as booking_count
      into v_least_service
      from public.services as service
      left join public.appointments as appointment
        on appointment.business_id = service.business_id
        and appointment.service_id = service.id
        and appointment.status not in ('cancelled', 'no_show')
        and appointment.scheduled_date >= current_date - 89
      where service.business_id = p_business_id
        and service.is_active
      group by service.id, service.name
      order by count(appointment.id) asc, service.name asc
      limit 1;

      if found and (v_top_service.service_id is null or v_least_service.id <> v_top_service.service_id)
        and v_least_service.booking_count <= 1
      then
        insert into public.business_insights (
          business_id, report_id, kind, priority, title, finding, evidence,
          recommendation, action_type, action_title, action_payload
        )
        values (
          p_business_id,
          v_report_id,
          'low_demand_service',
          'medium',
          format('%s has low booking demand', v_least_service.name),
          format(
            '%s recorded %s active bookings over the last 90 days.',
            v_least_service.name,
            v_least_service.booking_count
          ),
          jsonb_build_object(
            'serviceId', v_least_service.id,
            'serviceName', v_least_service.name,
            'bookingCount', v_least_service.booking_count,
            'lookbackDays', 90,
            'asOfDate', current_date
          ),
          'Review pricing, duration, or visibility for this service, or bundle it with your most popular offering.',
          'review_services',
          'Review underbooked service',
          jsonb_build_object('href', '/dashboard/services')
        );
      end if;
    end if;

    select count(*)::integer
    into v_inactive_customer_count
    from public.customers as customer
    where customer.business_id = p_business_id
      and exists (
        select 1
        from public.appointments as appointment
        where appointment.business_id = p_business_id
          and appointment.customer_id = customer.id
          and appointment.status not in ('cancelled', 'no_show')
      )
      and not exists (
        select 1
        from public.appointments as appointment
        where appointment.business_id = p_business_id
          and appointment.customer_id = customer.id
          and appointment.status not in ('cancelled', 'no_show')
          and appointment.scheduled_date >= current_date - 89
      );

    if v_inactive_customer_count > 0 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'inactive_customers',
        'medium',
        'Past clients have not rebooked recently',
        format(
          '%s customers with previous appointments have not booked in the last 90 days.',
          v_inactive_customer_count
        ),
        jsonb_build_object(
          'inactiveCustomerCount', v_inactive_customer_count,
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Review your customer list and send a follow-up reminder or seasonal booking offer to returning clients.',
        'review_customers',
        'Review customer list',
        jsonb_build_object('href', '/dashboard/customers')
      );
    end if;

    select count(*)::integer
    into v_unassigned_upcoming
    from public.appointments as appointment
    where appointment.business_id = p_business_id
      and appointment.status in ('pending', 'confirmed')
      and appointment.scheduled_date >= current_date
      and appointment.assigned_to is null;

    select
      coalesce(profile.full_name, 'Team member') as staff_name,
      count(appointment.id)::integer as appointment_count
    into v_top_staff
    from public.appointments as appointment
    join public.profiles as profile
      on profile.id = appointment.assigned_to
    where appointment.business_id = p_business_id
      and appointment.status not in ('cancelled', 'no_show')
      and appointment.scheduled_date >= current_date - 29
    group by profile.id, profile.full_name
    order by count(appointment.id) desc, profile.full_name asc
    limit 1;

    if v_unassigned_upcoming > 0 or found then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'staff_workload',
        case when v_unassigned_upcoming > 0 then 'medium' else 'positive' end,
        case when v_unassigned_upcoming > 0
          then 'Upcoming appointments need staff assignment'
          else 'Team appointment workload summary' end,
        case when v_unassigned_upcoming > 0
          then format(
            '%s upcoming appointments are currently unassigned.%s',
            v_unassigned_upcoming,
            case when v_top_staff.staff_name is not null
              then format(' %s leads recent bookings with %s appointments in the last 30 days.', v_top_staff.staff_name, v_top_staff.appointment_count)
              else '' end
          )
          else format(
            '%s handled the highest volume with %s active appointments over the last 30 days.',
            v_top_staff.staff_name,
            v_top_staff.appointment_count
          ) end,
        jsonb_build_object(
          'unassignedUpcomingCount', v_unassigned_upcoming,
          'topStaffName', v_top_staff.staff_name,
          'topStaffBookings30Days', coalesce(v_top_staff.appointment_count, 0),
          'asOfDate', current_date
        ),
        case when v_unassigned_upcoming > 0
          then 'Assign upcoming appointments to available team members to prevent scheduling gaps.'
          else 'Monitor staff workload distribution and balance bookings across your team.' end,
        case when v_unassigned_upcoming > 0 then 'review_appointments' else 'review_team' end,
        case when v_unassigned_upcoming > 0 then 'Assign upcoming bookings' else 'Review team workload' end,
        jsonb_build_object('href', case when v_unassigned_upcoming > 0 then '/dashboard/appointments' else '/dashboard/team' end)
      );
    end if;
  else
    select
      coalesce(
        sum(order_record.total_amount) filter (
          where order_record.order_date >= v_current_month - interval '6 months'
            and order_record.order_date < v_current_month - interval '3 months'
        ),
        0
      ),
      coalesce(
        sum(order_record.total_amount) filter (
          where order_record.order_date >= v_current_month - interval '3 months'
            and order_record.order_date < v_current_month
        ),
        0
      ),
      coalesce(
        sum(order_record.amount_paid) filter (
          where order_record.order_date >= v_current_month - interval '6 months'
            and order_record.order_date < v_current_month - interval '3 months'
        ),
        0
      ),
      coalesce(
        sum(order_record.amount_paid) filter (
          where order_record.order_date >= v_current_month - interval '3 months'
            and order_record.order_date < v_current_month
        ),
        0
      )
    into
      v_previous_revenue,
      v_recent_revenue,
      v_previous_collected,
      v_recent_collected
    from public.orders as order_record
    where order_record.business_id = p_business_id
      and order_record.status <> 'cancelled';

    if v_previous_revenue > 0 and v_recent_revenue <> v_previous_revenue then
      v_change_percent := round(
        ((v_recent_revenue - v_previous_revenue) / v_previous_revenue) * 100,
        2
      );

      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        case when v_recent_revenue < v_previous_revenue
          then 'sales_decline' else 'sales_growth' end,
        case when v_recent_revenue < v_previous_revenue
          then 'high' else 'positive' end,
        case when v_recent_revenue < v_previous_revenue
          then 'Non-cancelled order value declined across the latest completed months'
          else 'Non-cancelled order value increased across the latest completed months' end,
        format(
          'Non-cancelled order totals in the latest three completed months were %s compared with %s in the preceding three completed months (%s%%). Collected payments in those periods were %s and %s respectively.',
          to_char(v_recent_revenue, 'FM999,999,999,990.00'),
          to_char(v_previous_revenue, 'FM999,999,999,990.00'),
          to_char(abs(v_change_percent), 'FM999,990.00'),
          to_char(v_recent_collected, 'FM999,999,999,990.00'),
          to_char(v_previous_collected, 'FM999,999,999,990.00')
        ),
        jsonb_build_object(
          'currency', 'INR',
          'comparison', 'non-cancelled order totals across latest three completed months vs preceding three',
          'previousPeriodRevenue', v_previous_revenue,
          'recentPeriodRevenue', v_recent_revenue,
          'previousPeriodCollectedPayments', v_previous_collected,
          'recentPeriodCollectedPayments', v_recent_collected,
          'changePercent', v_change_percent,
          'previousPeriodStart', v_current_month - interval '6 months',
          'recentPeriodStart', v_current_month - interval '3 months',
          'asOfDate', current_date
        ),
        case when v_recent_revenue < v_previous_revenue
          then 'Review recent orders and compare the affected months with your earlier sales activity before changing pricing or promotions.'
          else 'Review which orders contributed to the increase and keep an eye on the trend over the next completed month.' end,
        'review_orders',
        'Review order history',
        jsonb_build_object('href', '/dashboard/orders')
      );
    end if;

    select count(*)::integer
    into v_inactive_customer_count
    from public.customers as customer
    where customer.business_id = p_business_id
      and customer.total_orders > 0
      and not exists (
        select 1
        from public.orders as order_record
        where order_record.business_id = p_business_id
          and order_record.customer_id = customer.id
          and order_record.status <> 'cancelled'
          and order_record.order_date >= current_date - 89
          and order_record.order_date <= current_date
      );

    if v_inactive_customer_count > 0 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'inactive_customers',
        'medium',
        'Previously purchasing customers have gone quiet',
        format(
          '%s customers with at least one non-cancelled order have not placed one in the last 90 days.',
          v_inactive_customer_count
        ),
        jsonb_build_object(
          'inactiveCustomerCount', v_inactive_customer_count,
          'inactiveDefinition', 'at least one non-cancelled order historically and none in the last 90 days',
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Review the customer list and consider a relevant follow-up for customers who have not ordered recently.',
        'review_customers',
        'Review customer list',
        jsonb_build_object('href', '/dashboard/customers')
      );
    end if;

    select
      item.product_id,
      item.product_name,
      item.product_sku,
      sum(item.quantity)::bigint as units_sold,
      coalesce(sum(item.line_total), 0)::numeric(14, 2) as sales_amount
    into v_best_seller
    from public.order_items as item
    join public.orders as order_record
      on order_record.id = item.order_id
      and order_record.business_id = item.business_id
    where item.business_id = p_business_id
      and order_record.status <> 'cancelled'
      and order_record.order_date >= current_date - 89
      and order_record.order_date <= current_date
    group by item.product_id, item.product_name, item.product_sku
    order by sum(item.quantity) desc, sum(item.line_total) desc, item.product_name
    limit 1;

    if found then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'best_seller',
        'positive',
        format('%s is the leading product by units sold', v_best_seller.product_name),
        format(
          '%s sold %s units and recorded %s in line sales over the last 90 days.',
          v_best_seller.product_name,
          v_best_seller.units_sold,
          to_char(v_best_seller.sales_amount, 'FM999,999,999,990.00')
        ),
        jsonb_build_object(
          'productId', v_best_seller.product_id,
          'productName', v_best_seller.product_name,
          'sku', v_best_seller.product_sku,
          'unitsSold', v_best_seller.units_sold,
          'lineSales', v_best_seller.sales_amount,
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Check this product''s current stock and recent sales before planning your next replenishment.',
        'review_products',
        'Review best-selling product',
        jsonb_build_object('href', '/dashboard/products')
      );
    end if;

    for v_product in
      select
        product.id,
        product.name,
        product.sku,
        product.category,
        product.available_stock,
        product.low_stock_threshold,
        coalesce(recent_sales.units_sold, 0)::bigint as units_sold_30_days,
        coalesce(movements.stock_received, 0)::bigint as stock_received_30_days,
        coalesce(movements.order_deductions, 0)::bigint as order_deductions_30_days
      from public.products as product
      left join lateral (
        select sum(item.quantity)::bigint as units_sold
        from public.order_items as item
        join public.orders as order_record
          on order_record.id = item.order_id
          and order_record.business_id = item.business_id
        where item.business_id = product.business_id
          and item.product_id = product.id
          and order_record.status <> 'cancelled'
          and order_record.order_date >= current_date - 29
          and order_record.order_date <= current_date
      ) as recent_sales on true
      left join lateral (
        select
          coalesce(
            sum(movement.change_quantity) filter (
              where movement.movement_type = 'stock_received'
            ),
            0
          )::bigint as stock_received,
          coalesce(
            sum(abs(movement.change_quantity)) filter (
              where movement.movement_type = 'order_deduction'
            ),
            0
          )::bigint as order_deductions
        from public.inventory_movements as movement
        where movement.business_id = product.business_id
          and movement.product_id = product.id
          and movement.created_at >= current_date - 29
          and movement.created_at <= now()
      ) as movements on true
      where product.business_id = p_business_id
        and product.is_active
        and product.available_stock <= product.low_stock_threshold
      order by
        (product.available_stock = 0) desc,
        recent_sales.units_sold desc nulls last,
        product.available_stock,
        product.name
      limit 10
    loop
      v_receipt_quantity := greatest(
        v_product.units_sold_30_days - v_product.available_stock,
        0
      );

      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'low_stock',
        case when v_product.available_stock = 0 then 'high' else 'medium' end,
        case when v_product.available_stock = 0
          then format('%s is out of stock', v_product.name)
          else format('%s is running low', v_product.name) end,
        format(
          '%s has %s units available (low-stock threshold: %s). %s non-cancelled units sold in the last 30 days; the inventory ledger records %s units received and %s units deducted for orders in that period.',
          v_product.name,
          v_product.available_stock,
          v_product.low_stock_threshold,
          v_product.units_sold_30_days,
          v_product.stock_received_30_days,
          v_product.order_deductions_30_days
        ),
        jsonb_build_object(
          'productId', v_product.id,
          'productName', v_product.name,
          'sku', v_product.sku,
          'category', v_product.category,
          'availableStock', v_product.available_stock,
          'lowStockThreshold', v_product.low_stock_threshold,
          'unitsSoldLast30Days', v_product.units_sold_30_days,
          'stockReceivedLast30Days', v_product.stock_received_30_days,
          'orderDeductionsLast30Days', v_product.order_deductions_30_days,
          'suggestedReceiptQuantity', v_receipt_quantity,
          'lookbackDays', 30,
          'asOfDate', current_date
        ),
        case when v_receipt_quantity > 0 then
          format(
            'Approve receiving %s units to bring available stock up to the number of units sold in the last 30 days. This is a historical-demand reference, not a supplier purchase order.',
            v_receipt_quantity
          )
        else
          'Review this product in Inventory. No replenishment quantity is suggested because recent 30-day sales do not exceed current stock.'
        end,
        case when v_receipt_quantity > 0
          then 'receive_stock' else 'review_inventory' end,
        case when v_receipt_quantity > 0
          then format('Receive %s units', v_receipt_quantity)
          else 'Review inventory level' end,
        case when v_receipt_quantity > 0 then
          jsonb_build_object(
            'product_id', v_product.id,
            'quantity', v_receipt_quantity,
            'units_sold_30_days', v_product.units_sold_30_days,
            'stock_at_generation', v_product.available_stock
          )
        else
          jsonb_build_object('href', '/dashboard/inventory')
        end
      );
    end loop;
  end if;

  insert into public.business_insight_actions (
    business_id,
    insight_id,
    action_type,
    title,
    reason,
    payload,
    created_by
  )
  select
    insight.business_id,
    insight.id,
    insight.action_type,
    insight.action_title,
    insight.recommendation,
    insight.action_payload,
    (select auth.uid())
  from public.business_insights as insight
  where insight.business_id = p_business_id
    and insight.report_id = v_report_id;

  update public.business_insights as insight
  set priority_rank = ranked.priority_position
  from (
    select
      candidate.id,
      row_number() over (
        order by
          case candidate.priority
            when 'high' then 1
            when 'medium' then 2
            else 3
          end,
          candidate.created_at,
          candidate.id
      )::integer as priority_position
    from public.business_insights as candidate
    where candidate.business_id = p_business_id
      and candidate.report_id = v_report_id
  ) as ranked
  where insight.id = ranked.id;

  update public.business_insight_reports as report
  set
    insight_count = (
      select count(*)::integer
      from public.business_insights as insight
      where insight.business_id = p_business_id
        and insight.report_id = v_report_id
    ),
    priority_order = coalesce(
      (
        select jsonb_agg(insight.id order by insight.priority_rank)
        from public.business_insights as insight
        where insight.business_id = p_business_id
          and insight.report_id = v_report_id
      ),
      '[]'::jsonb
    )
  where report.id = v_report_id;

  select jsonb_build_object(
    'id', report.id,
    'business_id', report.business_id,
    'ai_provider', report.ai_provider,
    'insight_count', report.insight_count,
    'created_at', report.created_at,
    'insights', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', insight.id,
            'kind', insight.kind,
            'priority', insight.priority,
            'priority_rank', insight.priority_rank,
            'title', insight.title,
            'finding', insight.finding,
            'evidence', insight.evidence,
            'recommendation', insight.recommendation,
            'action', jsonb_build_object(
              'id', action.id,
              'action_type', action.action_type,
              'title', action.title,
              'reason', action.reason,
              'payload', action.payload,
              'status', action.status
            )
          )
          order by insight.priority_rank
        )
        from public.business_insights as insight
        join public.business_insight_actions as action
          on action.business_id = insight.business_id
          and action.insight_id = insight.id
        where insight.business_id = report.business_id
          and insight.report_id = report.id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from public.business_insight_reports as report
  where report.id = v_report_id;

  return v_result;
end;
$$;

create or replace function public.generate_consulting_insights(
  p_business_id uuid,
  p_report_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delayed_count integer := 0;
  v_unpaid_count integer := 0;
  v_unpaid_amount numeric(14, 2) := 0;
  v_inactive_clients integer := 0;
  v_top_consultant record;
  v_unassigned_tasks integer := 0;
begin
  select count(*)::integer
  into v_delayed_count
  from public.engagements as engagement
  where engagement.business_id = p_business_id
    and engagement.status in ('upcoming', 'active', 'on_hold')
    and engagement.deadline < current_date;

  if v_delayed_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'delayed_engagements',
      'high',
      format('%s client engagement(s) are past deadline', v_delayed_count),
      format(
        '%s active or upcoming consulting engagements have passed their target deadline as of %s.',
        v_delayed_count,
        current_date
      ),
      jsonb_build_object(
        'delayedEngagements', v_delayed_count,
        'asOfDate', current_date
      ),
      'Review overdue engagements, update client timelines, or reassign open deliverables to clear bottlenecks.',
      'review_engagements',
      'Review delayed engagements',
      jsonb_build_object('href', '/dashboard/engagements')
    );
  end if;

  select
    count(*)::integer,
    coalesce(sum(engagement.fee_amount - engagement.amount_paid), 0)
  into v_unpaid_count, v_unpaid_amount
  from public.engagements as engagement
  where engagement.business_id = p_business_id
    and engagement.status in ('active', 'completed')
    and engagement.payment_status <> 'paid'
    and engagement.fee_amount > engagement.amount_paid;

  if v_unpaid_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'overdue_payments',
      'high',
      'Outstanding client fees awaiting collection',
      format(
        '%s active or completed engagements have %s in unpaid or partially paid fees.',
        v_unpaid_count,
        to_char(v_unpaid_amount, 'FM999,999,999,990.00')
      ),
      jsonb_build_object(
        'currency', 'INR',
        'unpaidEngagementCount', v_unpaid_count,
        'outstandingAmount', v_unpaid_amount,
        'asOfDate', current_date
      ),
      'Follow up on pending invoices and record received payments in Engagements.',
      'review_engagements',
      'Review unpaid engagements',
      jsonb_build_object('href', '/dashboard/engagements')
    );
  end if;

  select count(*)::integer
  into v_unassigned_tasks
  from public.engagement_tasks as task
  where task.business_id = p_business_id
    and task.status <> 'done'
    and task.assigned_to is null;

  select
    coalesce(profile.full_name, 'Team member') as staff_name,
    count(task.id)::integer as open_tasks
  into v_top_consultant
  from public.engagement_tasks as task
  join public.profiles as profile
    on profile.id = task.assigned_to
  where task.business_id = p_business_id
    and task.status <> 'done'
  group by profile.id, profile.full_name
  order by count(task.id) desc, profile.full_name asc
  limit 1;

  if v_unassigned_tasks > 0 or found then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'consultant_workload',
      case when v_unassigned_tasks > 0 then 'medium' else 'positive' end,
      case when v_unassigned_tasks > 0
        then 'Open deliverables need team assignment'
        else 'Team deliverable workload overview' end,
      case when v_unassigned_tasks > 0
        then format(
          '%s open deliverables have no assigned team member.%s',
          v_unassigned_tasks,
          case when v_top_consultant.staff_name is not null
            then format(' %s currently holds the most open tasks (%s).', v_top_consultant.staff_name, v_top_consultant.open_tasks)
            else '' end
        )
        else format(
          '%s currently has %s open deliverables assigned across active engagements.',
          v_top_consultant.staff_name,
          v_top_consultant.open_tasks
        ) end,
      jsonb_build_object(
        'unassignedTasks', v_unassigned_tasks,
        'topConsultant', v_top_consultant.staff_name,
        'topConsultantOpenTasks', coalesce(v_top_consultant.open_tasks, 0),
        'asOfDate', current_date
      ),
      case when v_unassigned_tasks > 0
        then 'Assign open deliverables to consultants so client deadlines stay on track.'
        else 'Review task distribution across your team to avoid delivery bottlenecks.' end,
      case when v_unassigned_tasks > 0 then 'review_tasks' else 'review_team' end,
      case when v_unassigned_tasks > 0 then 'Assign open tasks' else 'Review team workload' end,
      jsonb_build_object('href', case when v_unassigned_tasks > 0 then '/dashboard/tasks' else '/dashboard/team' end)
    );
  end if;

  select count(*)::integer
  into v_inactive_clients
  from public.customers as customer
  where customer.business_id = p_business_id
    and exists (
      select 1
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.customer_id = customer.id
        and engagement.status <> 'cancelled'
    )
    and not exists (
      select 1
      from public.engagements as engagement
      where engagement.business_id = p_business_id
        and engagement.customer_id = customer.id
        and engagement.status in ('upcoming', 'active', 'on_hold')
    );

  if v_inactive_clients > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'inactive_customers',
      'positive',
      'Past clients with no active engagement',
      format(
        '%s previous consulting clients currently have no active or upcoming engagement.',
        v_inactive_clients
      ),
      jsonb_build_object(
        'inactiveClientCount', v_inactive_clients,
        'asOfDate', current_date
      ),
      'Schedule a check-in or propose a follow-on advisory phase with past clients.',
      'review_customers',
      'Review client list',
      jsonb_build_object('href', '/dashboard/customers')
    );
  end if;
end;
$$;

create or replace function public.generate_agency_insights(
  p_business_id uuid,
  p_report_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delayed_count integer := 0;
  v_top_delayed record;
  v_at_risk record;
  v_budget_alert record;
  v_budget_pct numeric(6, 1);
  v_overdue_tasks integer := 0;
  v_unassigned_tasks integer := 0;
  v_inactive_clients integer := 0;
begin
  select count(*)::integer
  into v_delayed_count
  from public.campaigns as campaign
  where campaign.business_id = p_business_id
    and campaign.status in ('planning', 'active', 'paused')
    and campaign.deadline < current_date;

  if v_delayed_count > 0 then
    select campaign.name, campaign.client_name, campaign.deadline
    into v_top_delayed
    from public.campaigns as campaign
    where campaign.business_id = p_business_id
      and campaign.status in ('planning', 'active', 'paused')
      and campaign.deadline < current_date
    order by campaign.deadline asc
    limit 1;

    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'delayed_campaigns',
      'high',
      format('%s campaign(s) are behind schedule', v_delayed_count),
      format(
        '%s active or planned campaigns have passed their deadline. Earliest overdue: %s for %s (due %s).',
        v_delayed_count,
        v_top_delayed.name,
        v_top_delayed.client_name,
        v_top_delayed.deadline
      ),
      jsonb_build_object(
        'delayedCampaigns', v_delayed_count,
        'earliestOverdueCampaign', v_top_delayed.name,
        'earliestDeadline', v_top_delayed.deadline,
        'asOfDate', current_date
      ),
      'Review overdue campaigns, align revised launch dates with the client, and clear blocking creative tasks.',
      'review_campaigns',
      'Review delayed campaigns',
      jsonb_build_object('href', '/dashboard/campaigns')
    );
  end if;

  select
    campaign.id,
    campaign.name,
    campaign.client_name,
    campaign.deadline,
    (campaign.deadline - current_date)::integer as days_left,
    count(task.id)::integer as open_tasks
  into v_at_risk
  from public.campaigns as campaign
  join public.campaign_tasks as task
    on task.business_id = campaign.business_id
    and task.campaign_id = campaign.id
    and task.status <> 'done'
  where campaign.business_id = p_business_id
    and campaign.status in ('planning', 'active')
    and campaign.deadline >= current_date
    and campaign.deadline <= current_date + 7
  group by campaign.id, campaign.name, campaign.client_name, campaign.deadline
  order by campaign.deadline asc, count(task.id) desc
  limit 1;

  if found then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'campaign_at_risk',
      'high',
      format('%s has %s open tasks with deadline in %s day(s)', v_at_risk.name, v_at_risk.open_tasks, v_at_risk.days_left),
      format(
        'Campaign "%s" for %s is due on %s, and %s associated tasks are still incomplete.',
        v_at_risk.name,
        v_at_risk.client_name,
        v_at_risk.deadline,
        v_at_risk.open_tasks
      ),
      jsonb_build_object(
        'campaignId', v_at_risk.id,
        'campaignName', v_at_risk.name,
        'deadline', v_at_risk.deadline,
        'daysLeft', v_at_risk.days_left,
        'openTasks', v_at_risk.open_tasks,
        'asOfDate', current_date
      ),
      'Prioritize remaining creative deliverables or reassign tasks across the team to launch on schedule.',
      'review_campaign_tasks',
      'Review at-risk campaign tasks',
      jsonb_build_object('href', '/dashboard/campaign-tasks')
    );
  end if;

  select
    campaign.id,
    campaign.name,
    campaign.client_name,
    campaign.budget,
    campaign.spent,
    round((campaign.spent / campaign.budget) * 100, 1) as spend_pct
  into v_budget_alert
  from public.campaigns as campaign
  where campaign.business_id = p_business_id
    and campaign.status in ('planning', 'active', 'paused')
    and campaign.budget > 0
    and campaign.spent >= (campaign.budget * 0.85)
  order by (campaign.spent / campaign.budget) desc, campaign.deadline asc
  limit 1;

  if found then
    v_budget_pct := v_budget_alert.spend_pct;
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'campaign_budget_alert',
      case when v_budget_pct >= 100 then 'high' else 'medium' end,
      case when v_budget_pct >= 100
        then format('%s has reached 100%% of its budget', v_budget_alert.name)
        else format('%s is approaching its budget limit (%s%% used)', v_budget_alert.name, to_char(v_budget_pct, 'FM990.0')) end,
      format(
        'Campaign "%s" for %s has spent %s of its %s budget (%s%%).',
        v_budget_alert.name,
        v_budget_alert.client_name,
        to_char(v_budget_alert.spent, 'FM999,999,999,990.00'),
        to_char(v_budget_alert.budget, 'FM999,999,999,990.00'),
        to_char(v_budget_pct, 'FM990.0')
      ),
      jsonb_build_object(
        'currency', 'INR',
        'campaignId', v_budget_alert.id,
        'campaignName', v_budget_alert.name,
        'budget', v_budget_alert.budget,
        'spent', v_budget_alert.spent,
        'spendPercent', v_budget_pct,
        'asOfDate', current_date
      ),
      'Pause non-essential ad spend or request a client budget increase before further media/production costs accrue.',
      'review_campaigns',
      'Review campaign budgets',
      jsonb_build_object('href', '/dashboard/campaigns')
    );
  end if;

  select
    count(*) filter (where task.due_date is not null and task.due_date < current_date)::integer,
    count(*) filter (where task.assigned_to is null)::integer
  into v_overdue_tasks, v_unassigned_tasks
  from public.campaign_tasks as task
  where task.business_id = p_business_id
    and task.status <> 'done';

  if v_overdue_tasks > 0 or v_unassigned_tasks > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'overdue_campaign_tasks',
      case when v_overdue_tasks > 0 then 'high' else 'medium' end,
      case when v_overdue_tasks > 0
        then format('%s creative/campaign task(s) are overdue', v_overdue_tasks)
        else format('%s campaign task(s) are unassigned', v_unassigned_tasks) end,
      format(
        'There are %s overdue campaign tasks and %s unassigned open tasks across your agency.',
        v_overdue_tasks,
        v_unassigned_tasks
      ),
      jsonb_build_object(
        'overdueTasks', v_overdue_tasks,
        'unassignedTasks', v_unassigned_tasks,
        'asOfDate', current_date
      ),
      'Reassign unowned tasks and follow up with team members on overdue creative deliverables.',
      'review_campaign_tasks',
      'Review campaign tasks',
      jsonb_build_object('href', '/dashboard/campaign-tasks')
    );
  end if;

  select count(*)::integer
  into v_inactive_clients
  from public.customers as customer
  where customer.business_id = p_business_id
    and customer.account_status <> 'archived'
    and not exists (
      select 1
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.customer_id = customer.id
        and campaign.status in ('planning', 'active')
    )
    and not exists (
      select 1
      from public.campaigns as campaign
      where campaign.business_id = p_business_id
        and campaign.customer_id = customer.id
        and campaign.updated_at >= now() - interval '60 days'
    );

  if v_inactive_clients > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'inactive_customers',
      'medium',
      format('%s client account(s) have no recent campaign activity', v_inactive_clients),
      format(
        '%s non-archived agency clients have no active/planned campaigns and no campaign activity in the last 60 days.',
        v_inactive_clients
      ),
      jsonb_build_object(
        'inactiveClientCount', v_inactive_clients,
        'lookbackDays', 60,
        'asOfDate', current_date
      ),
      'Schedule an account check-in or pitch a new seasonal campaign to re-engage dormant clients.',
      'review_customers',
      'Review agency clients',
      jsonb_build_object('href', '/dashboard/customers')
    );
  end if;
end;
$$;

create or replace function public.generate_manufacturing_insights(
  p_business_id uuid,
  p_report_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := current_date;
  v_shortage_count integer := 0;
  v_shortage_names text := '';
  v_delayed_orders integer := 0;
  v_delayed_units integer := 0;
  v_delayed_names text := '';
  v_delayed_pos integer := 0;
  v_delayed_po_value numeric := 0;
  v_delayed_suppliers text := '';
  v_inspected_total integer := 0;
  v_rejected_total integer := 0;
  v_defect_rate numeric := 0;
  v_rejected_orders integer := 0;
  v_rising_cost_product text := null;
  v_rising_prev_unit_cost numeric := 0;
  v_rising_latest_unit_cost numeric := 0;
  v_rising_pct numeric := 0;
  v_total_machines integer := 0;
  v_unavailable_machines integer := 0;
  v_blocked_orders integer := 0;
  v_conflict_count integer := 0;
  v_spike_orders integer := 0;
  v_excess_units integer := 0;
  v_spike_materials text := '';
begin
  -- 1. Raw Material Shortages (low stock or insufficient for planned production)
  with planned_demand as (
    select
      pom.material_id,
      sum(pom.quantity_required)::integer as required_qty
    from public.production_order_materials as pom
    join public.production_orders as po
      on po.id = pom.production_order_id
      and po.business_id = pom.business_id
    where pom.business_id = p_business_id
      and po.status = 'planned'
    group by pom.material_id
  ),
  shortages as (
    select
      p.id,
      p.name,
      p.available_stock,
      p.low_stock_threshold,
      coalesce(pd.required_qty, 0) as required_qty
    from public.products as p
    left join planned_demand as pd on pd.material_id = p.id
    where p.business_id = p_business_id
      and p.is_active = true
      and (
        (p.item_type in ('raw_material', 'component') and p.available_stock <= p.low_stock_threshold)
        or (coalesce(pd.required_qty, 0) > 0 and p.available_stock < pd.required_qty)
      )
  )
  select
    count(*)::integer,
    coalesce(string_agg(name || ' (' || available_stock || ' left)', ', ' order by available_stock asc, name asc), '')
  into v_shortage_count, v_shortage_names
  from (
    select name, available_stock
    from shortages
    order by available_stock asc, name asc
    limit 4
  ) as top_shortages;

  if v_shortage_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'raw_material_shortage',
      'high',
      format('%s raw material%s running short', v_shortage_count, case when v_shortage_count = 1 then ' is' else 's are' end),
      format(
        '%s raw material%s below threshold or insufficient for planned production (%s).',
        v_shortage_count,
        case when v_shortage_count = 1 then ' is' else 's are' end,
        v_shortage_names
      ),
      jsonb_build_object(
        'shortage_count', v_shortage_count,
        'materials', v_shortage_names
      ),
      'Create purchase orders in Procurement for the affected materials before starting scheduled production runs so lines do not stall.',
      'review_procurement',
      'Reorder short raw materials',
      jsonb_build_object('shortage_count', v_shortage_count)
    );
  end if;

  -- 2. Delayed Production Orders
  select
    count(*)::integer,
    coalesce(sum(quantity_to_produce), 0)::integer,
    coalesce(string_agg(order_number || ' (' || product_name || ')', ', ' order by deadline asc), '')
  into v_delayed_orders, v_delayed_units, v_delayed_names
  from (
    select order_number, product_name, quantity_to_produce, deadline
    from public.production_orders
    where business_id = p_business_id
      and status in ('planned', 'in_progress')
      and deadline < v_today
    order by deadline asc
    limit 4
  ) as delayed;

  if v_delayed_orders > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'delayed_production_orders',
      'high',
      format('%s production order%s past deadline', v_delayed_orders, case when v_delayed_orders = 1 then ' is' else 's are' end),
      format(
        '%s active or planned production order%s (%s units) have passed their target deadline (%s).',
        v_delayed_orders,
        case when v_delayed_orders = 1 then '' else 's' end,
        v_delayed_units,
        v_delayed_names
      ),
      jsonb_build_object(
        'delayed_orders', v_delayed_orders,
        'delayed_units', v_delayed_units
      ),
      'Prioritize overdue batches, check material availability, or reassign workers and machines in Production Orders to recover schedule.',
      'review_production',
      'Review overdue production orders',
      jsonb_build_object('delayed_orders', v_delayed_orders)
    );
  end if;

  -- 3. Supplier Delivery Delays
  select
    count(*)::integer,
    coalesce(sum(total_cost), 0),
    coalesce(string_agg(po_number || ' (' || supplier_name || ')', ', ' order by expected_delivery asc), '')
  into v_delayed_pos, v_delayed_po_value, v_delayed_suppliers
  from (
    select po_number, supplier_name, total_cost, expected_delivery
    from public.purchase_orders
    where business_id = p_business_id
      and status = 'ordered'
      and expected_delivery is not null
      and expected_delivery < v_today
    order by expected_delivery asc
    limit 4
  ) as overdue_pos;

  if v_delayed_pos > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'supplier_delivery_delays',
      'high',
      format('%s supplier purchase order%s overdue', v_delayed_pos, case when v_delayed_pos = 1 then ' is' else 's are' end),
      format(
        '%s ordered purchase order%s worth ₹%s passed expected delivery (%s).',
        v_delayed_pos,
        case when v_delayed_pos = 1 then '' else 's' end,
        round(v_delayed_po_value, 2),
        v_delayed_suppliers
      ),
      jsonb_build_object(
        'overdue_purchase_orders', v_delayed_pos,
        'overdue_value', round(v_delayed_po_value, 2)
      ),
      'Follow up with delayed suppliers immediately or source backup inventory so raw material stockouts do not delay manufacturing.',
      'review_procurement',
      'Follow up on delayed deliveries',
      jsonb_build_object('overdue_purchase_orders', v_delayed_pos)
    );
  end if;

  -- 4. High Defect Rates & Rejected Products
  select
    coalesce(sum(inspected_quantity), 0)::integer,
    coalesce(sum(rejected_quantity), 0)::integer
  into v_inspected_total, v_rejected_total
  from public.quality_inspections
  where business_id = p_business_id;

  select count(*)::integer
  into v_rejected_orders
  from public.production_orders
  where business_id = p_business_id
    and qc_status in ('rejected', 'rework_required');

  if v_inspected_total > 0 then
    v_defect_rate := round((v_rejected_total::numeric / v_inspected_total::numeric) * 100, 1);
    if v_defect_rate >= 5 or v_rejected_orders > 0 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'high_defect_rate',
        case when v_defect_rate >= 10 or v_rejected_orders > 0 then 'high' else 'medium' end,
        format('Quality defect rate at %s%% (%s rejected units)', v_defect_rate, v_rejected_total),
        format(
          '%s of %s inspected units were rejected across quality checks, with %s batch%s currently flagged for rejection or rework.',
          v_rejected_total,
          v_inspected_total,
          v_rejected_orders,
          case when v_rejected_orders = 1 then '' else 'es' end
        ),
        jsonb_build_object(
          'defect_rate_pct', v_defect_rate,
          'rejected_units', v_rejected_total,
          'inspected_units', v_inspected_total,
          'flagged_orders', v_rejected_orders
        ),
        'Inspect defect notes in Quality Control, verify machine calibration and incoming raw material quality, and schedule rework where recoverable.',
        'review_quality_control',
        'Investigate quality defects',
        jsonb_build_object('defect_rate_pct', v_defect_rate)
      );
    end if;
  end if;

  -- 5. Rising Manufacturing Costs (compare latest vs prior batch unit cost per product)
  with latest_po_price as (
    select distinct on (poi.material_id)
      poi.material_id,
      poi.unit_cost
    from public.purchase_order_items as poi
    join public.purchase_orders as po
      on po.id = poi.purchase_order_id
      and po.business_id = poi.business_id
    where poi.business_id = p_business_id
      and po.status = 'received'
    order by poi.material_id, po.received_at desc nulls last, poi.created_at desc
  ),
  order_material_cost as (
    select
      pom.production_order_id,
      coalesce(
        sum(
          (case when pom.quantity_consumed > 0 then pom.quantity_consumed else pom.quantity_required end)
          * coalesce(lpp.unit_cost, mat.cost_price, 0)
        ),
        0
      ) as mat_cost
    from public.production_order_materials as pom
    left join latest_po_price as lpp on lpp.material_id = pom.material_id
    left join public.products as mat
      on mat.id = pom.material_id
      and mat.business_id = pom.business_id
    where pom.business_id = p_business_id
    group by pom.production_order_id
  ),
  order_extra_cost as (
    select
      pce.production_order_id,
      coalesce(sum(pce.amount), 0) as extra_cost
    from public.production_cost_entries as pce
    where pce.business_id = p_business_id
    group by pce.production_order_id
  ),
  unit_costs as (
    select
      po.id,
      po.product_id,
      po.product_name,
      po.created_at,
      round(
        (coalesce(omc.mat_cost, 0) + coalesce(oec.extra_cost, 0))
        / nullif(case when po.quantity_produced > 0 then po.quantity_produced else po.quantity_to_produce end, 0),
        2
      ) as unit_cost,
      row_number() over (partition by po.product_id order by po.created_at desc) as rn
    from public.production_orders as po
    left join order_material_cost as omc on omc.production_order_id = po.id
    left join order_extra_cost as oec on oec.production_order_id = po.id
    where po.business_id = p_business_id
      and po.status <> 'cancelled'
  ),
  cost_comparison as (
    select
      latest.product_name,
      prev.unit_cost as prev_cost,
      latest.unit_cost as latest_cost,
      round(((latest.unit_cost - prev.unit_cost) / prev.unit_cost) * 100, 1) as pct_increase
    from unit_costs as latest
    join unit_costs as prev
      on prev.product_id = latest.product_id
      and prev.rn = 2
    where latest.rn = 1
      and prev.unit_cost > 0
      and latest.unit_cost > prev.unit_cost * 1.05
    order by ((latest.unit_cost - prev.unit_cost) / prev.unit_cost) desc
    limit 1
  )
  select product_name, prev_cost, latest_cost, pct_increase
  into v_rising_cost_product, v_rising_prev_unit_cost, v_rising_latest_unit_cost, v_rising_pct
  from cost_comparison;

  if v_rising_cost_product is not null then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'rising_manufacturing_costs',
      case when v_rising_pct >= 15 then 'high' else 'medium' end,
      format('Unit manufacturing cost rose %s%% for %s', v_rising_pct, v_rising_cost_product),
      format(
        'Cost per unit for %s increased from ₹%s to ₹%s (+%s%%) compared to the previous production batch, compressing product margins.',
        v_rising_cost_product,
        v_rising_prev_unit_cost,
        v_rising_latest_unit_cost,
        v_rising_pct
      ),
      jsonb_build_object(
        'product_name', v_rising_cost_product,
        'previous_unit_cost', v_rising_prev_unit_cost,
        'latest_unit_cost', v_rising_latest_unit_cost,
        'increase_pct', v_rising_pct
      ),
      'Review material cost changes, labor hours, and overhead entries in Production Costing, and consider renegotiating supplier rates or adjusting selling prices.',
      'review_production_costing',
      'Audit rising production costs',
      jsonb_build_object('product_name', v_rising_cost_product)
    );
  end if;

  -- 6. Production Bottlenecks & Low Machine Availability
  select
    count(*)::integer,
    count(*) filter (where status in ('maintenance', 'offline'))::integer
  into v_total_machines, v_unavailable_machines
  from public.machines
  where business_id = p_business_id;

  select count(*)::integer
  into v_blocked_orders
  from public.production_orders as po
  join public.machines as m
    on m.id = po.machine_id
    and m.business_id = po.business_id
  where po.business_id = p_business_id
    and po.status in ('planned', 'in_progress')
    and m.status in ('maintenance', 'offline');

  select count(*)::integer
  into v_conflict_count
  from public.production_orders as a
  join public.production_orders as b
    on a.business_id = b.business_id
    and a.id < b.id
    and a.status in ('planned', 'in_progress')
    and b.status in ('planned', 'in_progress')
    and coalesce(a.scheduled_date, a.deadline) <= b.deadline
    and coalesce(b.scheduled_date, b.deadline) <= a.deadline
    and (
      (a.machine_id is not null and a.machine_id = b.machine_id)
      or (a.worker_id is not null and a.worker_id = b.worker_id)
    )
  where a.business_id = p_business_id;

  if v_blocked_orders > 0
    or v_conflict_count > 0
    or (v_total_machines > 0 and (v_unavailable_machines::numeric / v_total_machines::numeric) >= 0.4)
  then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'production_bottlenecks',
      case when v_blocked_orders > 0 or v_conflict_count > 0 then 'high' else 'medium' end,
      'Production scheduling bottlenecks detected',
      format(
        'Detected %s scheduling conflict%s, %s order%s assigned to unavailable machines, and %s of %s machines offline or in maintenance.',
        v_conflict_count,
        case when v_conflict_count = 1 then '' else 's' end,
        v_blocked_orders,
        case when v_blocked_orders = 1 then '' else 's' end,
        v_unavailable_machines,
        v_total_machines
      ),
      jsonb_build_object(
        'scheduling_conflicts', v_conflict_count,
        'blocked_orders', v_blocked_orders,
        'unavailable_machines', v_unavailable_machines,
        'total_machines', v_total_machines
      ),
      'Reassign conflicting production orders to available machines or operators in Workforce & Machines and prioritize maintenance completion.',
      'review_workforce_machines',
      'Resolve production bottlenecks',
      jsonb_build_object('conflicts', v_conflict_count, 'blocked_orders', v_blocked_orders)
    );
  end if;

  -- 7. Unusual Increases in Material Consumption
  select
    count(distinct pom.production_order_id)::integer,
    coalesce(sum(pom.quantity_consumed - pom.quantity_required), 0)::integer,
    coalesce(string_agg(distinct pom.material_name, ', '), '')
  into v_spike_orders, v_excess_units, v_spike_materials
  from public.production_order_materials as pom
  where pom.business_id = p_business_id
    and pom.quantity_consumed > pom.quantity_required;

  if v_spike_orders > 0 and v_excess_units > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'material_consumption_spike',
      'medium',
      format('Material consumption exceeded BOM by %s units', v_excess_units),
      format(
        'Actual material usage exceeded planned BOM quantities across %s production order%s (%s extra units of %s), raising material waste and unit cost.',
        v_spike_orders,
        case when v_spike_orders = 1 then '' else 's' end,
        v_excess_units,
        v_spike_materials
      ),
      jsonb_build_object(
        'affected_orders', v_spike_orders,
        'excess_units', v_excess_units,
        'materials', v_spike_materials
      ),
      'Audit scrap rates and machine calibration on the shop floor, and update the Bill of Materials if standard material requirements have changed.',
      'review_bom',
      'Audit BOM & material usage',
      jsonb_build_object('excess_units', v_excess_units)
    );
  end if;
end;
$$;

create or replace function public.generate_restaurant_insights(
  p_business_id uuid,
  p_report_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_shortage_count integer := 0;
  v_shortage_names text := '';
  v_waste_units integer := 0;
  v_waste_value numeric := 0;
  v_waste_items text := '';
  v_recent_rev numeric := 0;
  v_prev_rev numeric := 0;
  v_recent_orders integer := 0;
  v_prev_orders integer := 0;
  v_rev_change_pct numeric := 0;
  v_high_cost_dish text := null;
  v_high_cost_pct numeric := 0;
  v_high_cost_units integer := 0;
  v_slow_dishes_count integer := 0;
  v_slow_dishes_names text := '';
  v_top_dish_name text := null;
  v_top_dish_rev numeric := 0;
  v_top_dish_units integer := 0;
  v_total_recent_orders integer := 0;
  v_cancelled_or_unpaid integer := 0;
  v_issue_rate numeric := 0;
  v_inactive_diners integer := 0;
  v_inactive_names text := '';
begin
  -- 1. Food Inventory & Ingredient Shortages
  select
    count(*)::integer,
    coalesce(string_agg(name || ' (' || available_stock || ' left)', ', ' order by available_stock asc, name asc), '')
  into v_shortage_count, v_shortage_names
  from (
    select name, available_stock
    from public.products
    where business_id = p_business_id
      and is_active = true
      and available_stock <= low_stock_threshold
    order by
      case when item_type in ('raw_material', 'component') then 0 else 1 end,
      available_stock asc,
      name asc
    limit 4
  ) as low_items;

  if v_shortage_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'restaurant_ingredient_shortage',
      'high',
      format('%s food/ingredient item%s running low', v_shortage_count, case when v_shortage_count = 1 then ' is' else 's are' end),
      format(
        '%s active inventory item%s at or below threshold (%s), risking 86''d menu items during service.',
        v_shortage_count,
        case when v_shortage_count = 1 then ' is' else 's are' end,
        v_shortage_names
      ),
      jsonb_build_object(
        'shortage_count', v_shortage_count,
        'items', v_shortage_names
      ),
      'Restock critical ingredients in Inventory before peak service hours to avoid menu shortages and lost table revenue.',
      'review_inventory',
      'Restock low food inventory',
      jsonb_build_object('shortage_count', v_shortage_count)
    );
  end if;

  -- 2. Food Wastage & Stock Write-downs (negative stock adjustments in last 30 days)
  select
    coalesce(sum(abs(im.change_quantity)), 0)::integer,
    coalesce(sum(abs(im.change_quantity) * coalesce(p.cost_price, 0)), 0),
    coalesce(string_agg(distinct im.product_name, ', '), '')
  into v_waste_units, v_waste_value, v_waste_items
  from public.inventory_movements as im
  left join public.products as p
    on p.id = im.product_id
    and p.business_id = im.business_id
  where im.business_id = p_business_id
    and im.movement_type = 'stock_adjustment'
    and im.change_quantity < 0
    and im.created_at >= v_now - interval '30 days';

  if v_waste_units > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'restaurant_wastage_alert',
      case when v_waste_value >= 100 or v_waste_units >= 20 then 'high' else 'medium' end,
      format('%s inventory units written down in last 30 days', v_waste_units),
      format(
        'Negative stock adjustments removed %s units (~₹%s at cost) across %s, directly increasing food cost.',
        v_waste_units,
        round(v_waste_value, 2),
        v_waste_items
      ),
      jsonb_build_object(
        'waste_units', v_waste_units,
        'estimated_cost_loss', round(v_waste_value, 2),
        'items', v_waste_items
      ),
      'Review prep batch sizes, enforce FIFO storage rotation, and tighten portion controls on the affected ingredients.',
      'review_inventory',
      'Audit stock write-downs & waste',
      jsonb_build_object('waste_units', v_waste_units)
    );
  end if;

  -- 3. Restaurant Sales Trends (last 14 days vs prior 14 days)
  select
    coalesce(sum(total_amount) filter (where order_date >= (v_now - interval '14 days')::date), 0),
    count(*) filter (where order_date >= (v_now - interval '14 days')::date)::integer,
    coalesce(sum(total_amount) filter (where order_date >= (v_now - interval '28 days')::date and order_date < (v_now - interval '14 days')::date), 0),
    count(*) filter (where order_date >= (v_now - interval '28 days')::date and order_date < (v_now - interval '14 days')::date)::integer
  into v_recent_rev, v_recent_orders, v_prev_rev, v_prev_orders
  from public.orders
  where business_id = p_business_id
    and status <> 'cancelled'
    and order_date >= (v_now - interval '28 days')::date;

  if v_prev_rev > 0 and v_prev_orders >= 2 then
    v_rev_change_pct := round(((v_recent_rev - v_prev_rev) / v_prev_rev) * 100, 1);

    if v_rev_change_pct <= -12 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'restaurant_sales_decline',
        'high',
        format('Restaurant sales fell %s%% over the last 14 days', abs(v_rev_change_pct)),
        format(
          'Revenue dropped from ₹%s (%s orders) to ₹%s (%s orders) compared to the prior 14-day period.',
          round(v_prev_rev, 2),
          v_prev_orders,
          round(v_recent_rev, 2),
          v_recent_orders
        ),
        jsonb_build_object(
          'recent_revenue', round(v_recent_rev, 2),
          'previous_revenue', round(v_prev_rev, 2),
          'change_pct', v_rev_change_pct
        ),
        'Launch weekday meal combos, promote high-margin specials, and align kitchen/front-of-house staffing to protect margins.',
        'review_orders',
        'Review recent restaurant orders',
        jsonb_build_object('change_pct', v_rev_change_pct)
      );
    elsif v_rev_change_pct >= 15 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'restaurant_sales_growth',
        'positive',
        format('Restaurant sales grew %s%% over the last 14 days', v_rev_change_pct),
        format(
          'Revenue rose from ₹%s (%s orders) to ₹%s (%s orders), increasing kitchen throughput demand.',
          round(v_prev_rev, 2),
          v_prev_orders,
          round(v_recent_rev, 2),
          v_recent_orders
        ),
        jsonb_build_object(
          'recent_revenue', round(v_recent_rev, 2),
          'previous_revenue', round(v_prev_rev, 2),
          'change_pct', v_rev_change_pct
        ),
        'Increase par levels on top-selling ingredients and ensure peak-hour prep capacity keeps pace with higher order volume.',
        'review_orders',
        'Review sales growth & par levels',
        jsonb_build_object('change_pct', v_rev_change_pct)
      );
    end if;
  end if;

  -- 4. Menu Performance & Food Cost Margin (last 30 days)
  with dish_sales as (
    select
      oi.product_id,
      oi.product_name,
      sum(oi.quantity)::integer as units_sold,
      sum(oi.line_total) as revenue,
      p.cost_price,
      p.selling_price
    from public.order_items as oi
    join public.orders as o
      on o.id = oi.order_id
      and o.business_id = oi.business_id
    join public.products as p
      on p.id = oi.product_id
      and p.business_id = oi.business_id
    where oi.business_id = p_business_id
      and o.status <> 'cancelled'
      and o.order_date >= (v_now - interval '30 days')::date
    group by oi.product_id, oi.product_name, p.cost_price, p.selling_price
  )
  select
    product_name,
    round((cost_price / selling_price) * 100, 1),
    units_sold
  into v_high_cost_dish, v_high_cost_pct, v_high_cost_units
  from dish_sales
  where selling_price > 0
    and cost_price > 0
    and (cost_price / selling_price) > 0.40
  order by revenue desc
  limit 1;

  if v_high_cost_dish is not null then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'restaurant_menu_performance',
      'medium',
      format('%s has a high %s%% food cost', v_high_cost_dish, v_high_cost_pct),
      format(
        '%s (%s units sold in 30 days) exceeds the 40%% food-cost benchmark, squeezing dish profitability.',
        v_high_cost_dish,
        v_high_cost_units
      ),
      jsonb_build_object(
        'dish_name', v_high_cost_dish,
        'food_cost_pct', v_high_cost_pct,
        'units_sold', v_high_cost_units
      ),
      'Adjust menu pricing, review portion sizes, or renegotiate ingredient costs for this dish to restore target gross margin.',
      'review_products',
      'Optimize high-cost menu items',
      jsonb_build_object('dish_name', v_high_cost_dish, 'food_cost_pct', v_high_cost_pct)
    );
  else
    select
      count(*)::integer,
      coalesce(string_agg(name, ', ' order by name asc), '')
    into v_slow_dishes_count, v_slow_dishes_names
    from (
      select p.name
      from public.products as p
      where p.business_id = p_business_id
        and p.is_active = true
        and p.item_type = 'finished_good'
        and exists (
          select 1 from public.orders as o
          where o.business_id = p_business_id
            and o.status <> 'cancelled'
            and o.order_date >= (v_now - interval '30 days')::date
        )
        and not exists (
          select 1
          from public.order_items as oi
          join public.orders as o
            on o.id = oi.order_id
            and o.business_id = oi.business_id
          where oi.business_id = p_business_id
            and oi.product_id = p.id
            and o.status <> 'cancelled'
            and o.order_date >= (v_now - interval '30 days')::date
        )
      order by p.name asc
      limit 4
    ) as zero_sold;

    if v_slow_dishes_count > 0 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'restaurant_menu_performance',
        'medium',
        format('%s active menu item%s had zero orders in 30 days', v_slow_dishes_count, case when v_slow_dishes_count = 1 then '' else 's' end),
        format(
          '%s generated no sales in the past 30 days, tying up prep time and perishable ingredient stock.',
          v_slow_dishes_names
        ),
        jsonb_build_object(
          'slow_items_count', v_slow_dishes_count,
          'items', v_slow_dishes_names
        ),
        'Consider featuring slow-moving dishes as daily specials or trimming them from the menu to simplify kitchen prep.',
        'review_products',
        'Review slow-moving menu items',
        jsonb_build_object('slow_items_count', v_slow_dishes_count)
      );
    else
      select oi.product_name, sum(oi.line_total), sum(oi.quantity)::integer
      into v_top_dish_name, v_top_dish_rev, v_top_dish_units
      from public.order_items as oi
      join public.orders as o
        on o.id = oi.order_id
        and o.business_id = oi.business_id
      where oi.business_id = p_business_id
        and o.status <> 'cancelled'
        and o.order_date >= (v_now - interval '30 days')::date
      group by oi.product_name
      order by sum(oi.line_total) desc
      limit 1;

      if v_top_dish_name is not null then
        insert into public.business_insights (
          business_id, report_id, kind, priority, title, finding, evidence,
          recommendation, action_type, action_title, action_payload
        )
        values (
          p_business_id,
          p_report_id,
          'restaurant_menu_performance',
          'positive',
          format('Top menu performer: %s (₹%s)', v_top_dish_name, round(v_top_dish_rev, 2)),
          format(
            '%s led menu revenue over the last 30 days with %s units sold (₹%s total).',
            v_top_dish_name,
            v_top_dish_units,
            round(v_top_dish_rev, 2)
          ),
          jsonb_build_object(
            'dish_name', v_top_dish_name,
            'revenue', round(v_top_dish_rev, 2),
            'units_sold', v_top_dish_units
          ),
          'Feature this top-performing dish in combos or upsells and keep its core ingredients prioritized in inventory.',
          'review_products',
          'Highlight top menu performer',
          jsonb_build_object('dish_name', v_top_dish_name)
        );
      end if;
    end if;
  end if;

  -- 5. Order Patterns: Cancellations & Unpaid Orders (last 30 days)
  select
    count(*)::integer,
    count(*) filter (where status = 'cancelled' or payment_status <> 'paid')::integer
  into v_total_recent_orders, v_cancelled_or_unpaid
  from public.orders
  where business_id = p_business_id
    and order_date >= (v_now - interval '30 days')::date;

  if v_total_recent_orders >= 5 and v_cancelled_or_unpaid > 0 then
    v_issue_rate := round((v_cancelled_or_unpaid::numeric / v_total_recent_orders::numeric) * 100, 1);
    if v_issue_rate >= 15 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'restaurant_order_patterns',
        case when v_issue_rate >= 25 then 'high' else 'medium' end,
        format('%s%% of recent orders are cancelled or unpaid', v_issue_rate),
        format(
          '%s of %s orders in the last 30 days were cancelled or remain unpaid, causing kitchen waste and delayed cash collection.',
          v_cancelled_or_unpaid,
          v_total_recent_orders
        ),
        jsonb_build_object(
          'affected_orders', v_cancelled_or_unpaid,
          'total_orders', v_total_recent_orders,
          'issue_rate_pct', v_issue_rate
        ),
        'Review unpaid tabs and cancellation causes in Orders, and collect payment upfront for takeout or large group orders.',
        'review_orders',
        'Resolve unpaid & cancelled orders',
        jsonb_build_object('issue_rate_pct', v_issue_rate)
      );
    end if;
  end if;

  -- 6. Inactive Repeat Diners (ordered before, none in last 45 days)
  select
    count(*)::integer,
    coalesce(string_agg(name, ', ' order by total_spending desc), '')
  into v_inactive_diners, v_inactive_names
  from (
    select c.name, c.total_spending
    from public.customers as c
    where c.business_id = p_business_id
      and c.total_orders >= 1
      and not exists (
        select 1
        from public.orders as o
        where o.business_id = p_business_id
          and o.customer_id = c.id
          and o.status <> 'cancelled'
          and o.order_date >= (v_now - interval '45 days')::date
      )
    order by c.total_spending desc
    limit 4
  ) as lapsed;

  if v_inactive_diners > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'restaurant_repeat_diners',
      'medium',
      format('%s past diner%s have not ordered in 45+ days', v_inactive_diners, case when v_inactive_diners = 1 then '' else 's' end),
      format(
        '%s previous customer%s (%s) have not placed an order in over 45 days, reducing repeat dining revenue.',
        v_inactive_diners,
        case when v_inactive_diners = 1 then '' else 's' end,
        v_inactive_names
      ),
      jsonb_build_object(
        'inactive_diners', v_inactive_diners,
        'sample_customers', v_inactive_names
      ),
      'Send a seasonal menu update or win-back discount to lapsed regulars in Customers to bring back repeat traffic.',
      'review_customers',
      'Re-engage lapsed diners',
      jsonb_build_object('inactive_diners', v_inactive_diners)
    );
  end if;
end;
$$;

create or replace function public.generate_ecommerce_insights(
  p_business_id uuid,
  p_report_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_unfulfilled_count integer := 0;
  v_unfulfilled_value numeric := 0;
  v_total_orders_30d integer := 0;
  v_return_count_30d integer := 0;
  v_refund_total_30d numeric := 0;
  v_return_rate numeric := 0;
  v_low_stock_count integer := 0;
  v_low_stock_names text := '';
  v_recent_rev numeric := 0;
  v_prev_rev numeric := 0;
  v_rev_change_pct numeric := 0;
  v_lapsed_buyers integer := 0;
begin
  -- 1. Unfulfilled / Delayed Shipments (orders > 2 days old not yet shipped/delivered)
  select
    count(*)::integer,
    coalesce(sum(o.total_amount), 0)
  into v_unfulfilled_count, v_unfulfilled_value
  from public.orders as o
  left join public.order_shipments as s
    on s.business_id = o.business_id
    and s.order_id = o.id
  where o.business_id = p_business_id
    and o.status in ('pending', 'confirmed', 'processing')
    and o.order_date <= (v_now - interval '2 days')::date
    and (s.id is null or s.status in ('unfulfilled', 'packed', 'failed'));

  if v_unfulfilled_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'ecommerce_fulfillment_backlog',
      'high',
      format('%s online order%s awaiting shipment', v_unfulfilled_count, case when v_unfulfilled_count = 1 then '' else 's' end),
      format(
        '%s order%s worth ₹%s placed over 48 hours ago have not shipped yet, risking delivery SLAs and customer satisfaction.',
        v_unfulfilled_count,
        case when v_unfulfilled_count = 1 then '' else 's' end,
        round(v_unfulfilled_value, 2)
      ),
      jsonb_build_object(
        'unfulfilled_orders', v_unfulfilled_count,
        'value', round(v_unfulfilled_value, 2)
      ),
      'Pack and dispatch overdue orders in Shipping & Fulfillment and attach carrier tracking numbers.',
      'review_fulfillment',
      'Dispatch overdue shipments',
      jsonb_build_object('unfulfilled_orders', v_unfulfilled_count)
    );
  end if;

  -- 2. Return & Refund Rate (last 30 days)
  select count(*)::integer
  into v_total_orders_30d
  from public.orders
  where business_id = p_business_id
    and status <> 'cancelled'
    and order_date >= (v_now - interval '30 days')::date;

  select
    count(*)::integer,
    coalesce(sum(refund_amount), 0)
  into v_return_count_30d, v_refund_total_30d
  from public.order_returns
  where business_id = p_business_id
    and status <> 'rejected'
    and created_at >= v_now - interval '30 days';

  if v_total_orders_30d >= 4 and v_return_count_30d > 0 then
    v_return_rate := round((v_return_count_30d::numeric / v_total_orders_30d::numeric) * 100, 1);
    if v_return_rate >= 8 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'ecommerce_high_return_rate',
        case when v_return_rate >= 15 then 'high' else 'medium' end,
        format('Store return rate at %s%% (₹%s refunded)', v_return_rate, round(v_refund_total_30d, 2)),
        format(
          '%s returns across %s orders in the last 30 days reduced net revenue by ₹%s.',
          v_return_count_30d,
          v_total_orders_30d,
          round(v_refund_total_30d, 2)
        ),
        jsonb_build_object(
          'return_rate_pct', v_return_rate,
          'return_count', v_return_count_30d,
          'refund_total', round(v_refund_total_30d, 2)
        ),
        'Review return reasons in Returns & Refunds, improve product descriptions/packaging, and restock resellable items.',
        'review_returns',
        'Audit product return reasons',
        jsonb_build_object('return_rate_pct', v_return_rate)
      );
    end if;
  end if;

  -- 3. Online Catalog Stockouts & Low Stock
  select
    count(*)::integer,
    coalesce(string_agg(name || ' (' || available_stock || ' left)', ', ' order by available_stock asc, name asc), '')
  into v_low_stock_count, v_low_stock_names
  from (
    select name, available_stock
    from public.products
    where business_id = p_business_id
      and is_active = true
      and available_stock <= low_stock_threshold
    order by available_stock asc, name asc
    limit 4
  ) as low_items;

  if v_low_stock_count > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'ecommerce_low_stock',
      'high',
      format('%s active product listing%s low on stock', v_low_stock_count, case when v_low_stock_count = 1 then '' else 's' end),
      format(
        '%s online SKU%s at or below reorder threshold (%s), risking overselling or lost conversions.',
        v_low_stock_count,
        case when v_low_stock_count = 1 then ' is' else 's are' end,
        v_low_stock_names
      ),
      jsonb_build_object('low_stock_count', v_low_stock_count, 'items', v_low_stock_names),
      'Replenish inventory for fast-moving SKUs before they stock out.',
      'review_inventory',
      'Restock low online SKUs',
      jsonb_build_object('low_stock_count', v_low_stock_count)
    );
  end if;

  -- 4. Sales Trend (14d vs prior 14d)
  select
    coalesce(sum(total_amount) filter (where order_date >= (v_now - interval '14 days')::date), 0),
    coalesce(sum(total_amount) filter (where order_date >= (v_now - interval '28 days')::date and order_date < (v_now - interval '14 days')::date), 0)
  into v_recent_rev, v_prev_rev
  from public.orders
  where business_id = p_business_id
    and status <> 'cancelled'
    and order_date >= (v_now - interval '28 days')::date;

  if v_prev_rev > 0 then
    v_rev_change_pct := round(((v_recent_rev - v_prev_rev) / v_prev_rev) * 100, 1);
    if v_rev_change_pct <= -15 or v_rev_change_pct >= 15 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        p_report_id,
        'ecommerce_sales_trend',
        case when v_rev_change_pct < 0 then 'high' else 'positive' end,
        format(
          'Online sales %s %s%% over last 14 days',
          case when v_rev_change_pct >= 0 then 'grew' else 'fell' end,
          abs(v_rev_change_pct)
        ),
        format(
          'Gross order revenue moved from ₹%s to ₹%s compared to the prior 14 days.',
          round(v_prev_rev, 2),
          round(v_recent_rev, 2)
        ),
        jsonb_build_object(
          'recent_revenue', round(v_recent_rev, 2),
          'previous_revenue', round(v_prev_rev, 2),
          'change_pct', v_rev_change_pct
        ),
        case
          when v_rev_change_pct < 0 then 'Run targeted promotions on best-sellers and follow up on unpaid carts/orders.'
          else 'Ensure top-selling SKUs have sufficient safety stock and shipping capacity to sustain growth.'
        end,
        'review_orders',
        'Review store order performance',
        jsonb_build_object('change_pct', v_rev_change_pct)
      );
    end if;
  end if;

  -- 5. Repeat Buyer Retention
  select count(*)::integer
  into v_lapsed_buyers
  from public.customers as c
  where c.business_id = p_business_id
    and c.total_orders >= 1
    and not exists (
      select 1
      from public.orders as o
      where o.business_id = p_business_id
        and o.customer_id = c.id
        and o.status <> 'cancelled'
        and o.order_date >= (v_now - interval '45 days')::date
    );

  if v_lapsed_buyers > 0 then
    insert into public.business_insights (
      business_id, report_id, kind, priority, title, finding, evidence,
      recommendation, action_type, action_title, action_payload
    )
    values (
      p_business_id,
      p_report_id,
      'ecommerce_repeat_buyers',
      'medium',
      format('%s past buyer%s inactive for 45+ days', v_lapsed_buyers, case when v_lapsed_buyers = 1 then '' else 's' end),
      format(
        '%s previous online shopper%s have not placed an order in over 45 days.',
        v_lapsed_buyers,
        case when v_lapsed_buyers = 1 then '' else 's' end
      ),
      jsonb_build_object('lapsed_buyers', v_lapsed_buyers),
      'Launch a win-back offer or restock alert to bring back previous customers.',
      'review_customers',
      'Re-engage lapsed shoppers',
      jsonb_build_object('lapsed_buyers', v_lapsed_buyers)
    );
  end if;
end;
$$;

notify pgrst, 'reload schema';
