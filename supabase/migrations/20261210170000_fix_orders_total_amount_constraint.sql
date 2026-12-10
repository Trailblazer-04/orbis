-- Forward-only migration: allow shipping and service_fee in orders.total_amount
-- Previously orders_check1 required total_amount = subtotal - discount_amount,
-- which blocked storefront orders with shipping > 0 and restaurant orders with service_fee > 0.

alter table public.orders
  drop constraint if exists orders_check1;

alter table public.orders
  drop constraint if exists orders_total_amount_check;

alter table public.orders
  add constraint orders_total_amount_check
  check (total_amount >= round(subtotal - discount_amount + service_fee, 2));

notify pgrst, 'reload schema';
