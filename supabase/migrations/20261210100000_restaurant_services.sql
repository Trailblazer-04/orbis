-- Lightweight Restaurant Service Management (Dine-in, Takeaway, Delivery)

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'restaurant_service_type'
  ) then
    create type public.restaurant_service_type as enum (
      'dine_in',
      'takeaway',
      'delivery'
    );
  end if;
end;
$$;

create table if not exists public.restaurant_service_configs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_type public.restaurant_service_type not null,
  is_enabled boolean not null default true,
  default_prep_minutes integer not null default 15 check (default_prep_minutes between 1 and 240),
  service_fee numeric(12, 2) not null default 0 check (service_fee >= 0),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurant_service_configs_unique unique (business_id, service_type)
);

drop trigger if exists set_restaurant_service_configs_updated_at on public.restaurant_service_configs;
create trigger set_restaurant_service_configs_updated_at
before update on public.restaurant_service_configs
for each row execute function public.set_updated_at();

alter table public.restaurant_service_configs enable row level security;

drop policy if exists "Business members can view restaurant service configs" on public.restaurant_service_configs;
create policy "Business members can view restaurant service configs"
on public.restaurant_service_configs
for select
to authenticated
using ((select public.is_business_member(business_id)));

drop policy if exists "Business admins can insert restaurant service configs" on public.restaurant_service_configs;
create policy "Business admins can insert restaurant service configs"
on public.restaurant_service_configs
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

drop policy if exists "Business admins can update restaurant service configs" on public.restaurant_service_configs;
create policy "Business admins can update restaurant service configs"
on public.restaurant_service_configs
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

revoke all on table public.restaurant_service_configs from anon, authenticated;
grant select, insert, update on table public.restaurant_service_configs to authenticated;

alter table public.orders
  add column if not exists service_type public.restaurant_service_type,
  add column if not exists delivery_address text check (delivery_address is null or length(delivery_address) <= 300),
  add column if not exists service_fee numeric(12, 2) not null default 0 check (service_fee >= 0);

create or replace function public.sync_order_service_to_kitchen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel text;
begin
  if new.service_type is null then
    return new;
  end if;

  v_channel := case new.service_type
    when 'dine_in' then 'Dine-in'
    when 'takeaway' then 'Takeaway'
    when 'delivery' then 'Delivery'
  end;

  update public.kitchen_tickets
  set table_or_channel = coalesce(nullif(trim(table_or_channel), ''), v_channel)
  where business_id = new.business_id
    and order_id = new.id;

  return new;
end;
$$;

drop trigger if exists sync_order_service_to_kitchen_trigger on public.orders;
create trigger sync_order_service_to_kitchen_trigger
after insert or update of service_type on public.orders
for each row execute function public.sync_order_service_to_kitchen();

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

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('restaurant-services', false, array['orders', 'products'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('restaurant', 'restaurant-services', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'restaurant-services'
from public.businesses as business
where business.industry_key = 'restaurant'
on conflict (business_id, module_key) do nothing;

-- Seed default Dine-in, Takeaway, Delivery configs for existing restaurant businesses
insert into public.restaurant_service_configs (
  business_id,
  service_type,
  is_enabled,
  default_prep_minutes,
  service_fee
)
select
  b.id,
  s.service_type::public.restaurant_service_type,
  true,
  case s.service_type when 'delivery' then 30 when 'takeaway' then 15 else 20 end,
  0
from public.businesses as b
cross join (values ('dine_in'), ('takeaway'), ('delivery')) as s(service_type)
where b.industry_key = 'restaurant'
on conflict (business_id, service_type) do nothing;
