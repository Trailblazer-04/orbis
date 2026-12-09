create table public.business_insight_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  ai_provider text not null default 'rules'
    check (ai_provider in ('rules', 'gemini', 'groq')),
  insight_count integer not null default 0 check (insight_count >= 0),
  priority_order jsonb not null default '[]'::jsonb
    check (jsonb_typeof(priority_order) = 'array'),
  scheduled_for date,
  created_at timestamptz not null default now(),
  constraint business_insight_reports_business_id_id_key
    unique (business_id, id)
);

create table public.business_insights (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  report_id uuid not null,
  kind text not null check (
    kind in (
      'low_stock',
      'sales_decline',
      'sales_growth',
      'best_seller',
      'inactive_customers'
    )
  ),
  priority text not null check (priority in ('high', 'medium', 'positive')),
  priority_rank integer not null default 100 check (priority_rank > 0),
  title text not null check (length(trim(title)) between 1 and 200),
  finding text not null check (length(trim(finding)) between 1 and 1000),
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  recommendation text not null
    check (length(trim(recommendation)) between 1 and 1000),
  action_type text not null check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers'
    )
  ),
  action_title text not null check (length(trim(action_title)) between 1 and 160),
  action_payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(action_payload) = 'object'),
  created_at timestamptz not null default now(),
  constraint business_insights_business_report_fkey
    foreign key (business_id, report_id)
    references public.business_insight_reports (business_id, id)
    on delete cascade,
  constraint business_insights_business_id_id_key unique (business_id, id)
);

create table public.business_insight_actions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  insight_id uuid not null,
  action_type text not null check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers'
    )
  ),
  title text not null check (length(trim(title)) between 1 and 160),
  reason text not null check (length(trim(reason)) between 1 and 1000),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  constraint business_insight_actions_business_insight_fkey
    foreign key (business_id, insight_id)
    references public.business_insights (business_id, id)
    on delete cascade,
  constraint business_insight_actions_review_check
    check (
      (status = 'pending' and reviewed_by is null and reviewed_at is null)
      or (status <> 'pending' and reviewed_at is not null)
    ),
  constraint business_insight_actions_applied_check
    check (
      (action_type = 'receive_stock' and status = 'approved')
        = (applied_at is not null)
    )
);

create index business_insight_reports_business_created_idx
  on public.business_insight_reports (business_id, created_at desc);
create unique index business_insight_reports_business_scheduled_for_idx
  on public.business_insight_reports (business_id, scheduled_for)
  where scheduled_for is not null;
create index business_insights_business_report_priority_idx
  on public.business_insights (business_id, report_id, priority_rank);
create index business_insight_actions_business_created_idx
  on public.business_insight_actions (business_id, created_at desc);

alter table public.business_insight_reports enable row level security;
alter table public.business_insights enable row level security;
alter table public.business_insight_actions enable row level security;

create policy "Business members can view their insight reports"
on public.business_insight_reports
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business members can view their insights"
on public.business_insights
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business members can view their insight actions"
on public.business_insight_actions
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table
  public.business_insight_reports,
  public.business_insights,
  public.business_insight_actions
from anon, authenticated;
grant select on table
  public.business_insight_reports,
  public.business_insights,
  public.business_insight_actions
to authenticated;

create function public.generate_business_insight_report(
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
  v_previous_revenue numeric(14, 2) := 0;
  v_recent_revenue numeric(14, 2) := 0;
  v_previous_collected numeric(14, 2) := 0;
  v_recent_collected numeric(14, 2) := 0;
  v_change_percent numeric(8, 2);
  v_inactive_customer_count integer := 0;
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
      business_id,
      report_id,
      kind,
      priority,
      title,
      finding,
      evidence,
      recommendation,
      action_type,
      action_title,
      action_payload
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
        'currency', 'USD',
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
      business_id,
      report_id,
      kind,
      priority,
      title,
      finding,
      evidence,
      recommendation,
      action_type,
      action_title,
      action_payload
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
      business_id,
      report_id,
      kind,
      priority,
      title,
      finding,
      evidence,
      recommendation,
      action_type,
      action_title,
      action_payload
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
      business_id,
      report_id,
      kind,
      priority,
      title,
      finding,
      evidence,
      recommendation,
      action_type,
      action_title,
      action_payload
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

create function public.prioritize_business_insights(
  p_business_id uuid,
  p_report_id uuid,
  p_ordered_insight_ids uuid[],
  p_provider text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_insight_count integer;
begin
  if coalesce((select auth.role()), '') <> 'service_role'
    and not public.is_business_admin(p_business_id)
  then
    raise exception 'Only business owners and admins can prioritize insights.'
      using errcode = '42501';
  end if;
  if p_provider not in ('gemini', 'groq') or p_provider is null then
    raise exception 'Choose a supported AI provider.';
  end if;
  if not exists (
    select 1
    from public.business_insight_reports as report
    where report.business_id = p_business_id
      and report.id = p_report_id
  ) then
    raise exception 'Insight report not found.';
  end if;

  select count(*)::integer
  into v_insight_count
  from public.business_insights as insight
  where insight.business_id = p_business_id
    and insight.report_id = p_report_id;

  if coalesce(cardinality(p_ordered_insight_ids), 0) <> v_insight_count
    or (
      select count(distinct supplied.id)
      from unnest(p_ordered_insight_ids) as supplied(id)
    ) <> v_insight_count
    or exists (
      select 1
      from unnest(p_ordered_insight_ids) as supplied(id)
      where not exists (
        select 1
        from public.business_insights as insight
        where insight.business_id = p_business_id
          and insight.report_id = p_report_id
          and insight.id = supplied.id
      )
    )
  then
    raise exception 'The priority list must contain every insight in this report exactly once.';
  end if;

  update public.business_insights as insight
  set priority_rank = supplied.ordinality::integer
  from unnest(p_ordered_insight_ids) with ordinality as supplied(id, ordinality)
  where insight.business_id = p_business_id
    and insight.report_id = p_report_id
    and insight.id = supplied.id;

  update public.business_insight_reports as report
  set
    priority_order = to_jsonb(p_ordered_insight_ids),
    ai_provider = p_provider
  where report.business_id = p_business_id
    and report.id = p_report_id;

  return true;
end;
$$;

create function public.decide_business_insight_action(
  p_business_id uuid,
  p_action_id uuid,
  p_decision text
)
returns public.business_insight_actions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action public.business_insight_actions%rowtype;
  v_product public.products%rowtype;
  v_recent_units bigint;
  v_quantity bigint;
  v_updated_action public.business_insight_actions%rowtype;
begin
  if not public.is_business_owner(p_business_id) then
    raise exception 'Only the business owner can approve or reject insight actions.'
      using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') or p_decision is null then
    raise exception 'Choose approve or reject.';
  end if;

  select *
  into v_action
  from public.business_insight_actions as action
  where action.id = p_action_id
    and action.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Insight action not found.';
  end if;
  if v_action.status <> 'pending' then
    raise exception 'This insight action has already been reviewed.';
  end if;

  if p_decision = 'approved' and v_action.action_type = 'receive_stock' then
    v_quantity := (v_action.payload ->> 'quantity')::bigint;
    if v_quantity < 1 or v_quantity > 2147483647 then
      raise exception 'The suggested stock quantity is invalid.';
    end if;

    select *
    into v_product
    from public.products as product
    where product.id = (v_action.payload ->> 'product_id')::uuid
      and product.business_id = p_business_id
    for update;

    if not found then
      raise exception 'The suggested product is no longer available.';
    end if;

    select coalesce(sum(item.quantity), 0)::bigint
    into v_recent_units
    from public.order_items as item
    join public.orders as order_record
      on order_record.id = item.order_id
      and order_record.business_id = item.business_id
    where item.business_id = p_business_id
      and item.product_id = v_product.id
      and order_record.status <> 'cancelled'
      and order_record.order_date >= current_date - 29
      and order_record.order_date <= current_date;

    if v_quantity <> greatest(v_recent_units - v_product.available_stock, 0)
      or v_product.available_stock <>
        (v_action.payload ->> 'stock_at_generation')::integer
      or v_recent_units <>
        (v_action.payload ->> 'units_sold_30_days')::bigint
    then
      raise exception 'Business data changed since this recommendation was generated. Generate fresh insights before approving it.';
    end if;

    perform public.adjust_product_stock(
      p_business_id,
      v_product.id,
      v_quantity::integer,
      'stock_received',
      format(
        'Owner-approved insight: replenish to match the last 30 days of unit sales (%s units).',
        v_recent_units
      )
    );
  end if;

  update public.business_insight_actions as action
  set
    status = p_decision,
    reviewed_by = (select auth.uid()),
    reviewed_at = now(),
    applied_at = case
      when p_decision = 'approved' and v_action.action_type = 'receive_stock'
        then now()
      else null
    end
  where action.id = p_action_id
    and action.business_id = p_business_id
  returning * into v_updated_action;

  return v_updated_action;
end;
$$;

revoke all on function public.generate_business_insight_report(uuid, date)
  from public, anon, authenticated;
revoke all on function public.prioritize_business_insights(uuid, uuid, uuid[], text)
  from public, anon, authenticated;
revoke all on function public.decide_business_insight_action(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.generate_business_insight_report(uuid, date)
  to authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to service_role;
grant execute on function public.prioritize_business_insights(uuid, uuid, uuid[], text)
  to authenticated;
grant execute on function public.prioritize_business_insights(uuid, uuid, uuid[], text)
  to service_role;
grant execute on function public.decide_business_insight_action(uuid, uuid, text)
  to authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

create function public.invoke_orbis_daily_insights()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app_url text;
  v_cron_secret text;
begin
  select secret.decrypted_secret
  into v_app_url
  from vault.decrypted_secrets as secret
  where secret.name = 'orbis_app_url';

  select secret.decrypted_secret
  into v_cron_secret
  from vault.decrypted_secrets as secret
  where secret.name = 'orbis_insights_cron_secret';

  if nullif(trim(v_app_url), '') is null
    or nullif(trim(v_cron_secret), '') is null
  then
    raise warning
      'Orbis daily insights are not configured. Add orbis_app_url and orbis_insights_cron_secret to Supabase Vault.';
    return;
  end if;

  perform net.http_post(
    url := rtrim(trim(v_app_url), '/') || '/api/cron/business-insights',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || trim(v_cron_secret),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 600000
  );
end;
$$;

revoke all on function public.invoke_orbis_daily_insights()
  from public, anon, authenticated;

select cron.unschedule(jobid)
from cron.job
where jobname = 'orbis-business-insights-daily';

select cron.schedule(
  'orbis-business-insights-daily',
  '0 6 * * *',
  'select public.invoke_orbis_daily_insights();'
);
