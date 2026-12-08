create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  sku text not null check (length(trim(sku)) between 1 and 64),
  description text,
  category text not null check (length(trim(category)) between 1 and 60),
  selling_price numeric(12, 2) not null check (selling_price >= 0),
  cost_price numeric(12, 2) not null check (cost_price >= 0),
  available_stock integer not null default 0 check (available_stock >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_description_length_check
    check (description is null or length(description) <= 1000)
);

create unique index products_business_sku_idx
  on public.products (business_id, lower(sku));

create index products_business_created_at_idx
  on public.products (business_id, created_at desc);

create trigger set_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

alter table public.products enable row level security;

create policy "Business members can view their products"
on public.products
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can add products"
on public.products
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can update their products"
on public.products
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can delete their products"
on public.products
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.products from anon, authenticated;

grant select, delete on table public.products to authenticated;
grant insert (
  business_id,
  name,
  sku,
  description,
  category,
  selling_price,
  cost_price,
  available_stock,
  low_stock_threshold,
  is_active
)
on table public.products
to authenticated;
grant update (
  name,
  sku,
  description,
  category,
  selling_price,
  cost_price,
  available_stock,
  low_stock_threshold,
  is_active
)
on table public.products
to authenticated;
