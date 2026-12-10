-- Forward-only migration: automatically deduct and restore recipe ingredients (BOM items)
-- in Kitchen Stock when Restaurant orders are confirmed or cancelled.
-- Non-restaurant industries keep their existing order stock behavior unchanged.

create or replace function public.update_order_status(
  p_business_id uuid,
  p_order_id uuid,
  p_status public.order_status,
  p_amount_paid numeric
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_industry_key text;
  v_item record;
  v_recipe_item record;
  v_stock integer;
  v_mat_name text;
  v_payment_status public.payment_status;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage orders.'
      using errcode = '42501';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'Enter a valid amount paid.';
  end if;

  if p_amount_paid <> round(p_amount_paid, 2) then
    raise exception 'Amount paid can have no more than 2 decimals.';
  end if;

  select *
  into v_order
  from public.orders as existing_order
  where existing_order.id = p_order_id
    and existing_order.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if p_amount_paid > v_order.total_amount then
    raise exception 'Amount paid cannot exceed the order total.';
  end if;

  if p_status is distinct from v_order.status then
    if not (
      (v_order.status = 'pending' and p_status in ('confirmed', 'cancelled'))
      or (v_order.status = 'confirmed' and p_status in ('processing', 'cancelled'))
      or (v_order.status = 'processing' and p_status in ('shipped', 'cancelled'))
      or (v_order.status = 'shipped' and p_status = 'delivered')
    ) then
      raise exception 'That order status change is not allowed.';
    end if;
  end if;

  select b.industry_key
  into v_industry_key
  from public.businesses as b
  where b.id = p_business_id;

  if v_order.status = 'pending' and p_status = 'confirmed' then
    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where business_id = p_business_id
        and order_id = p_order_id
      group by product_id
      order by product_id
    loop
      select available_stock
      into v_stock
      from public.products
      where business_id = p_business_id
        and id = v_item.product_id
      for update;

      if not found then
        raise exception 'A product in this order is no longer available.';
      end if;

      if v_stock < v_item.quantity then
        raise exception 'Insufficient stock to confirm this order. Available: %, requested: %.',
          v_stock, v_item.quantity;
      end if;
    end loop;

    if v_industry_key = 'restaurant' then
      for v_recipe_item in
        select
          bi.material_id,
          greatest(1, round(sum(bi.quantity_per_unit * oi.quantity))::integer) as required_qty
        from public.order_items as oi
        join public.bill_of_materials as bom
          on bom.business_id = oi.business_id
          and bom.product_id = oi.product_id
        join public.bom_items as bi
          on bi.business_id = bom.business_id
          and bi.bom_id = bom.id
        where oi.business_id = p_business_id
          and oi.order_id = p_order_id
        group by bi.material_id
        order by bi.material_id
      loop
        select available_stock, name
        into v_stock, v_mat_name
        from public.products
        where business_id = p_business_id
          and id = v_recipe_item.material_id
        for update;

        if not found then
          raise exception 'A recipe ingredient in this order is no longer available.';
        end if;

        if v_stock < v_recipe_item.required_qty then
          raise exception 'Insufficient kitchen stock for ingredient "%". Available: %, required: %.',
            v_mat_name, v_stock, v_recipe_item.required_qty;
        end if;
      end loop;
    end if;

    perform set_config('orbis.inventory_movement_type', 'order_deduction', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Stock deducted when order ' || v_order.order_number || ' was confirmed.',
      true
    );
    perform set_config('orbis.inventory_order_id', v_order.id::text, true);

    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where business_id = p_business_id
        and order_id = p_order_id
      group by product_id
      order by product_id
    loop
      update public.products
      set available_stock = available_stock - v_item.quantity
      where business_id = p_business_id
        and id = v_item.product_id;
    end loop;

    if v_industry_key = 'restaurant' then
      perform set_config(
        'orbis.inventory_movement_reason',
        'Recipe ingredient consumption for order ' || v_order.order_number || '.',
        true
      );

      for v_recipe_item in
        select
          bi.material_id,
          greatest(1, round(sum(bi.quantity_per_unit * oi.quantity))::integer) as required_qty
        from public.order_items as oi
        join public.bill_of_materials as bom
          on bom.business_id = oi.business_id
          and bom.product_id = oi.product_id
        join public.bom_items as bi
          on bi.business_id = bom.business_id
          and bi.bom_id = bom.id
        where oi.business_id = p_business_id
          and oi.order_id = p_order_id
        group by bi.material_id
        order by bi.material_id
      loop
        update public.products
        set available_stock = available_stock - v_recipe_item.required_qty
        where business_id = p_business_id
          and id = v_recipe_item.material_id;
      end loop;
    end if;
  elsif v_order.status in ('confirmed', 'processing')
    and p_status = 'cancelled'
  then
    perform set_config('orbis.inventory_movement_type', 'order_restoration', true);
    perform set_config(
      'orbis.inventory_movement_reason',
      'Stock restored when order ' || v_order.order_number || ' was cancelled.',
      true
    );
    perform set_config('orbis.inventory_order_id', v_order.id::text, true);

    for v_item in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where business_id = p_business_id
        and order_id = p_order_id
      group by product_id
      order by product_id
    loop
      update public.products
      set available_stock = available_stock + v_item.quantity
      where business_id = p_business_id
        and id = v_item.product_id;
    end loop;

    if v_industry_key = 'restaurant' then
      perform set_config(
        'orbis.inventory_movement_reason',
        'Recipe ingredients restored when order ' || v_order.order_number || ' was cancelled.',
        true
      );

      for v_recipe_item in
        select
          bi.material_id,
          greatest(1, round(sum(bi.quantity_per_unit * oi.quantity))::integer) as required_qty
        from public.order_items as oi
        join public.bill_of_materials as bom
          on bom.business_id = oi.business_id
          and bom.product_id = oi.product_id
        join public.bom_items as bi
          on bi.business_id = bom.business_id
          and bi.bom_id = bom.id
        where oi.business_id = p_business_id
          and oi.order_id = p_order_id
        group by bi.material_id
        order by bi.material_id
      loop
        update public.products
        set available_stock = available_stock + v_recipe_item.required_qty
        where business_id = p_business_id
          and id = v_recipe_item.material_id;
      end loop;
    end if;
  end if;

  if v_order.total_amount = 0 or p_amount_paid = v_order.total_amount then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  update public.orders
  set
    status = p_status,
    amount_paid = p_amount_paid,
    payment_status = v_payment_status
  where business_id = p_business_id
    and id = p_order_id
  returning * into v_order;

  perform public.refresh_customer_order_metrics(p_business_id, v_order.customer_id);
  return v_order;
end;
$$;

notify pgrst, 'reload schema';
