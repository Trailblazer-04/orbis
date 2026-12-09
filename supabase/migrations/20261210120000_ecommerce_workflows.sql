-- E-commerce Workflows: Shipping & Fulfillment, Returns & Refunds, Analytics & AI Insights

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'fulfillment_status'
  ) then
    create type public.fulfillment_status as enum (
      'unfulfilled',
      'packed',
      'shipped',
      'in_transit',
      'delivered',
      'failed'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'return_status'
  ) then
    create type public.return_status as enum (
      'requested',
      'approved',
      'received',
      'refunded',
      'rejected'
    );
  end if;
end;
$$;

create sequence if not exists public.return_number_seq start with 1001 increment by 1;

create table if not exists public.order_shipments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_id uuid not null,
  carrier text not null check (length(trim(carrier)) between 1 and 80),
  tracking_number text check (tracking_number is null or length(trim(tracking_number)) <= 120),
  shipping_method text not null default 'Standard' check (length(trim(shipping_method)) between 1 and 60),
  shipping_address text not null check (length(trim(shipping_address)) between 2 and 300),
  shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
  status public.fulfillment_status not null default 'unfulfilled',
  notes text check (notes is null or length(notes) <= 500),
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_shipments_business_order_fkey
    foreign key (business_id, order_id)
    references public.orders (business_id, id)
    on delete cascade,
  constraint order_shipments_unique_order unique (business_id, order_id)
);

create index if not exists order_shipments_business_status_idx
  on public.order_shipments (business_id, status, created_at desc);

drop trigger if exists set_order_shipments_updated_at on public.order_shipments;
create trigger set_order_shipments_updated_at
before update on public.order_shipments
for each row execute function public.set_updated_at();

alter table public.order_shipments enable row level security;

drop policy if exists "Business members can view order shipments" on public.order_shipments;
create policy "Business members can view order shipments"
on public.order_shipments
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert order shipments" on public.order_shipments;
create policy "Business admins can insert order shipments"
on public.order_shipments
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update order shipments" on public.order_shipments;
create policy "Business admins can update order shipments"
on public.order_shipments
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

revoke all on table public.order_shipments from anon, authenticated;
grant select, insert, update on table public.order_shipments to authenticated;

create table if not exists public.order_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  return_number text not null unique default ('RET-' || nextval('public.return_number_seq')::text),
  order_id uuid not null,
  customer_id uuid,
  reason text not null check (length(trim(reason)) between 2 and 200),
  status public.return_status not null default 'requested',
  refund_amount numeric(12, 2) not null default 0 check (refund_amount >= 0),
  restock_inventory boolean not null default true,
  stock_restocked boolean not null default false,
  notes text check (notes is null or length(notes) <= 1000),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_returns_business_id_id_key unique (business_id, id),
  constraint order_returns_business_order_fkey
    foreign key (business_id, order_id)
    references public.orders (business_id, id)
    on delete cascade,
  constraint order_returns_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete set null
);

create index if not exists order_returns_business_status_idx
  on public.order_returns (business_id, status, created_at desc);

drop trigger if exists set_order_returns_updated_at on public.order_returns;
create trigger set_order_returns_updated_at
before update on public.order_returns
for each row execute function public.set_updated_at();

alter table public.order_returns enable row level security;

drop policy if exists "Business members can view order returns" on public.order_returns;
create policy "Business members can view order returns"
on public.order_returns
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert order returns" on public.order_returns;
create policy "Business admins can insert order returns"
on public.order_returns
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update order returns" on public.order_returns;
create policy "Business admins can update order returns"
on public.order_returns
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

revoke all on table public.order_returns from anon, authenticated;
grant select, insert, update on table public.order_returns to authenticated;

create table if not exists public.order_return_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  return_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  product_sku text not null,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  constraint order_return_items_business_return_fkey
    foreign key (business_id, return_id)
    references public.order_returns (business_id, id)
    on delete cascade,
  constraint order_return_items_business_product_fkey
    foreign key (business_id, product_id)
    references public.products (business_id, id)
    on delete no action
);

alter table public.order_return_items enable row level security;

drop policy if exists "Business members can view order return items" on public.order_return_items;
create policy "Business members can view order return items"
on public.order_return_items
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.order_return_items from anon, authenticated;
grant select on table public.order_return_items to authenticated;

create or replace function public.upsert_order_shipment(
  p_business_id uuid,
  p_order_id uuid,
  p_carrier text,
  p_tracking_number text,
  p_shipping_method text,
  p_shipping_address text,
  p_shipping_cost numeric,
  p_status public.fulfillment_status,
  p_notes text
)
returns public.order_shipments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_shipment public.order_shipments%rowtype;
  v_now timestamptz := now();
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage shipments.'
      using errcode = '42501';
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
    raise exception 'Cancelled orders cannot be shipped.'
      using errcode = '22023';
  end if;

  insert into public.order_shipments (
    business_id,
    order_id,
    carrier,
    tracking_number,
    shipping_method,
    shipping_address,
    shipping_cost,
    status,
    notes,
    shipped_at,
    delivered_at
  )
  values (
    p_business_id,
    p_order_id,
    trim(p_carrier),
    nullif(trim(coalesce(p_tracking_number, '')), ''),
    trim(p_shipping_method),
    trim(p_shipping_address),
    coalesce(p_shipping_cost, 0),
    p_status,
    nullif(trim(coalesce(p_notes, '')), ''),
    case when p_status in ('shipped', 'in_transit', 'delivered') then v_now else null end,
    case when p_status = 'delivered' then v_now else null end
  )
  on conflict (business_id, order_id)
  do update set
    carrier = excluded.carrier,
    tracking_number = excluded.tracking_number,
    shipping_method = excluded.shipping_method,
    shipping_address = excluded.shipping_address,
    shipping_cost = excluded.shipping_cost,
    status = excluded.status,
    notes = excluded.notes,
    shipped_at = case
      when excluded.status in ('shipped', 'in_transit', 'delivered') then coalesce(public.order_shipments.shipped_at, v_now)
      else public.order_shipments.shipped_at
    end,
    delivered_at = case
      when excluded.status = 'delivered' then coalesce(public.order_shipments.delivered_at, v_now)
      else null
    end
  returning * into v_shipment;

  if p_status = 'packed' and v_order.status in ('pending', 'confirmed') then
    update public.orders
    set status = 'processing'
    where id = v_order.id
      and business_id = p_business_id;
  elsif p_status in ('shipped', 'in_transit') and v_order.status in ('pending', 'confirmed', 'processing') then
    update public.orders
    set status = 'shipped'
    where id = v_order.id
      and business_id = p_business_id;
  elsif p_status = 'delivered' then
    update public.orders
    set status = 'delivered'
    where id = v_order.id
      and business_id = p_business_id;
  end if;

  return v_shipment;
end;
$$;

create or replace function public.create_order_return(
  p_business_id uuid,
  p_order_id uuid,
  p_reason text,
  p_refund_amount numeric,
  p_restock_inventory boolean,
  p_notes text,
  p_items jsonb
)
returns public.order_returns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_return public.order_returns%rowtype;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can create returns.'
      using errcode = '42501';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
    and business_id = p_business_id;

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
    coalesce(p_refund_amount, 0),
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
    least(entry.quantity, oi.quantity)
  from jsonb_to_recordset(p_items) as entry(product_id uuid, quantity integer)
  join public.order_items as oi
    on oi.business_id = p_business_id
    and oi.order_id = v_order.id
    and oi.product_id = entry.product_id
  where entry.quantity > 0;

  if not exists (
    select 1 from public.order_return_items
    where return_id = v_return.id and business_id = p_business_id
  ) then
    raise exception 'None of the selected items belong to this order.'
      using errcode = '22023';
  end if;

  return v_return;
end;
$$;

create or replace function public.transition_order_return(
  p_business_id uuid,
  p_return_id uuid,
  p_next_status public.return_status
)
returns public.order_returns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ret public.order_returns%rowtype;
  v_item record;
  v_should_restock boolean := false;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can process returns.'
      using errcode = '42501';
  end if;

  select *
  into v_ret
  from public.order_returns
  where id = p_return_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Return request not found.' using errcode = 'P0002';
  end if;

  if p_next_status = v_ret.status then
    return v_ret;
  end if;

  v_should_restock := (not v_ret.stock_restocked)
    and v_ret.restock_inventory
    and p_next_status in ('received', 'refunded');

  if v_should_restock then
    perform set_config('orbis.inventory_movement_type', 'order_restoration', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Returned items restocked from ' || v_ret.return_number || '.',
      true
    );
    perform set_config('orbis.inventory_order_id', v_ret.order_id::text, true);

    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_return_items
      where return_id = v_ret.id
        and business_id = p_business_id
      group by product_id
      order by product_id
    loop
      update public.products
      set available_stock = available_stock + v_item.quantity
      where id = v_item.product_id
        and business_id = p_business_id;
    end loop;
  end if;

  update public.order_returns
  set
    status = p_next_status,
    stock_restocked = case when v_should_restock then true else stock_restocked end,
    resolved_at = case
      when p_next_status in ('refunded', 'rejected') then coalesce(resolved_at, now())
      else resolved_at
    end
  where id = v_ret.id
  returning * into v_ret;

  return v_ret;
end;
$$;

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
      'restaurant_repeat_diners',
      'ecommerce_fulfillment_backlog',
      'ecommerce_high_return_rate',
      'ecommerce_low_stock',
      'ecommerce_sales_trend',
      'ecommerce_repeat_buyers'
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
      'review_bom',
      'review_fulfillment',
      'review_returns'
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
      'review_bom',
      'review_fulfillment',
      'review_returns'
    )
  );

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
        '%s order%s worth $%s placed over 48 hours ago have not shipped yet, risking delivery SLAs and customer satisfaction.',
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
        format('Store return rate at %s%% ($%s refunded)', v_return_rate, round(v_refund_total_30d, 2)),
        format(
          '%s returns across %s orders in the last 30 days reduced net revenue by $%s.',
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
          'Gross order revenue moved from $%s to $%s compared to the prior 14 days.',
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
  v_is_ecommerce boolean := false;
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
    ),
    coalesce(
      (
        select b.industry_key = 'ecommerce'
        from public.businesses as b
        where b.id = p_business_id
      ),
      false
    )
  into v_is_agency, v_is_consulting, v_is_manufacturing, v_is_restaurant, v_is_ecommerce;

  if not v_is_agency
    and not v_is_consulting
    and not v_is_manufacturing
    and not v_is_restaurant
    and not v_is_ecommerce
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
  elsif v_is_restaurant then
    perform public.generate_restaurant_insights(p_business_id, v_report_id);
  else
    perform public.generate_ecommerce_insights(p_business_id, v_report_id);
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

revoke all on function public.upsert_order_shipment(uuid, uuid, text, text, text, text, numeric, public.fulfillment_status, text)
  from public, anon, authenticated;
grant execute on function public.upsert_order_shipment(uuid, uuid, text, text, text, text, numeric, public.fulfillment_status, text)
  to authenticated;

revoke all on function public.create_order_return(uuid, uuid, text, numeric, boolean, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order_return(uuid, uuid, text, numeric, boolean, text, jsonb)
  to authenticated;

revoke all on function public.transition_order_return(uuid, uuid, public.return_status)
  from public, anon, authenticated;
grant execute on function public.transition_order_return(uuid, uuid, public.return_status)
  to authenticated;

revoke all on function public.generate_ecommerce_insights(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.generate_ecommerce_insights(uuid, uuid)
  to service_role;

revoke all on function public.generate_business_insight_report(uuid, date)
  from public, anon, authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to authenticated;
grant execute on function public.generate_business_insight_report(uuid, date)
  to service_role;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('fulfillment', false, array['orders', 'products']),
  ('returns', false, array['orders', 'products', 'inventory']),
  ('ecommerce-analytics', false, array['orders', 'products', 'inventory'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('ecommerce', 'fulfillment', true, true),
  ('ecommerce', 'returns', true, true),
  ('ecommerce', 'ecommerce-analytics', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, template_module.module_key
from public.businesses as business
join public.industry_template_modules as template_module
  on template_module.industry_key = business.industry_key
  and template_module.is_available
  and template_module.enabled_by_default
where business.industry_key = 'ecommerce'
on conflict (business_id, module_key) do nothing;
