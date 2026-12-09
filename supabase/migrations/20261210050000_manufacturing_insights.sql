-- Manufacturing AI Insights via existing generate_business_insight_report system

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
      'material_consumption_spike'
    )
  );

alter table public.business_insights
  drop constraint if exists business_insights_action_type_check,
  add constraint business_insights_action_type_check check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers',
      'review_appointments',
      'review_services',
      'review_team',
      'review_engagements',
      'review_tasks',
      'review_campaigns',
      'review_campaign_tasks',
      'review_production',
      'review_quality_control',
      'review_procurement',
      'review_production_costing',
      'review_workforce_machines',
      'review_bom'
    )
  );

alter table public.business_insight_actions
  drop constraint if exists business_insight_actions_action_type_check,
  add constraint business_insight_actions_action_type_check check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers',
      'review_appointments',
      'review_services',
      'review_team',
      'review_engagements',
      'review_tasks',
      'review_campaigns',
      'review_campaign_tasks',
      'review_production',
      'review_quality_control',
      'review_procurement',
      'review_production_costing',
      'review_workforce_machines',
      'review_bom'
    )
  );

update public.module_catalog
set required_module_keys = array[]::text[]
where module_key = 'insights';

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('manufacturing', 'insights', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'insights'
from public.businesses as business
where business.industry_key = 'manufacturing'
on conflict (business_id, module_key) do nothing;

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
        '%s ordered purchase order%s worth $%s passed expected delivery (%s).',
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
        'Cost per unit for %s increased from $%s to $%s (+%s%%) compared to the previous production batch, compressing product margins.',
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
    )
  into v_is_agency, v_is_consulting, v_is_manufacturing;

  if not v_is_agency and not v_is_consulting and not v_is_manufacturing then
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
  else
    perform public.generate_manufacturing_insights(p_business_id, v_report_id);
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

revoke all on function public.generate_manufacturing_insights(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.generate_manufacturing_insights(uuid, uuid)
  to service_role;

revoke all on function public.generate_business_insight_report(uuid, date)
  from public, anon, authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to service_role;
