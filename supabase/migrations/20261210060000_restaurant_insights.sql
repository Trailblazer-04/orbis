-- Restaurant-specific AI Insights via existing generate_business_insight_report system

alter table public.business_insights
  drop constraint if exists business_insights_kind_check,
  add constraint business_insights_kind_check check (
    kind in (
      'low_stock',
      'sales_decline',
      'sales_growth',
      'best_seller',
      'inactive_customers',
      'high_cancellation_rate',
      'top_service',
      'low_demand_service',
      'booking_trend_decline',
      'booking_trend_growth',
      'staff_workload',
      'delayed_engagements',
      'overdue_payments',
      'consulting_revenue_growth',
      'consulting_revenue_decline',
      'consultant_workload',
      'delayed_campaigns',
      'campaign_at_risk',
      'campaign_budget_alert',
      'overdue_campaign_tasks',
      'raw_material_shortage',
      'delayed_production_orders',
      'rising_manufacturing_costs',
      'high_defect_rate',
      'supplier_delivery_delays',
      'production_bottlenecks',
      'material_consumption_spike',
      'restaurant_ingredient_shortage',
      'restaurant_wastage_alert',
      'restaurant_sales_decline',
      'restaurant_sales_growth',
      'restaurant_menu_performance',
      'restaurant_order_patterns',
      'restaurant_repeat_diners'
    )
  );

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('restaurant', 'insights', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'insights'
from public.businesses as business
where business.industry_key = 'restaurant'
on conflict (business_id, module_key) do nothing;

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
        'Negative stock adjustments removed %s units (~$%s at cost) across %s, directly increasing food cost.',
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
          'Revenue dropped from $%s (%s orders) to $%s (%s orders) compared to the prior 14-day period.',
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
          'Revenue rose from $%s (%s orders) to $%s (%s orders), increasing kitchen throughput demand.',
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
          format('Top menu performer: %s ($%s)', v_top_dish_name, round(v_top_dish_rev, 2)),
          format(
            '%s led menu revenue over the last 30 days with %s units sold ($%s total).',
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
    coalesce(string_agg(full_name, ', ' order by total_spending desc), '')
  into v_inactive_diners, v_inactive_names
  from (
    select c.full_name, c.total_spending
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

create or replace function public.generate_business_insight_report(
  p_business_id uuid,
  p_scheduled_for date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_consulting boolean := false;
  v_is_agency boolean := false;
  v_is_manufacturing boolean := false;
  v_is_restaurant boolean := false;
  v_report_id uuid;
  v_result jsonb;
begin
  select
    (
      exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'campaigns'
      )
      and not exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'orders'
      )
    ),
    (
      exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'engagements'
      )
      and not exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'orders'
      )
    ),
    (
      exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key in ('production', 'bom')
      )
      and not exists (
        select 1
        from public.business_modules as bm
        where bm.business_id = p_business_id
          and bm.module_key = 'orders'
      )
    ),
    coalesce(
      (
        select b.industry_key = 'restaurant'
        from public.businesses as b
        where b.id = p_business_id
      ),
      false
    )
  into v_is_agency, v_is_consulting, v_is_manufacturing, v_is_restaurant;

  if not v_is_agency
    and not v_is_consulting
    and not v_is_manufacturing
    and not v_is_restaurant
  then
    return public.generate_core_business_insight_report(
      p_business_id,
      p_scheduled_for
    );
  end if;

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

  if v_is_agency then
    perform public.generate_agency_insights(p_business_id, v_report_id);
  elsif v_is_consulting then
    perform public.generate_consulting_insights(p_business_id, v_report_id);
  elsif v_is_manufacturing then
    perform public.generate_manufacturing_insights(p_business_id, v_report_id);
  else
    perform public.generate_restaurant_insights(p_business_id, v_report_id);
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

revoke all on function public.generate_restaurant_insights(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.generate_restaurant_insights(uuid, uuid)
  to service_role;

revoke all on function public.generate_business_insight_report(uuid, date)
  from public, anon, authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to service_role;
