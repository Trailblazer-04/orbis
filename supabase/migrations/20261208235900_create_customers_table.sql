create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (
    length(trim(name)) between 2 and 120
  ),
  email text,
  phone text,
  total_orders integer not null default 0 check (total_orders >= 0),
  total_spending numeric(12, 2) not null default 0 check (total_spending >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_email_length_check
    check (email is null or length(email) <= 254),
  constraint customers_phone_length_check
    check (phone is null or length(phone) <= 30)
);

create index customers_business_created_at_idx
  on public.customers (business_id, created_at desc);

create trigger set_customers_updated_at
before update on public.customers
for each row execute function public.set_updated_at();

alter table public.customers enable row level security;

create policy "Business members can view their customers"
on public.customers
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can add customers"
on public.customers
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can update their customers"
on public.customers
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can delete their customers"
on public.customers
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.customers from anon, authenticated;

grant select, delete on table public.customers to authenticated;
grant insert (business_id, name, email, phone)
on table public.customers
to authenticated;
grant update (name, email, phone)
on table public.customers
to authenticated;
