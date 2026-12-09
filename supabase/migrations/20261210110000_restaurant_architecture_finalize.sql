-- Finalize Restaurant Services architecture:
-- 1. Enable shared BOM (recipe costing) and Procurement (suppliers & POs) for restaurant template
-- 2. Auto-seed Dine-in, Takeaway, Delivery configs on new restaurant workspace creation

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('restaurant', 'bom', true, true),
  ('restaurant', 'procurement', true, true)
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
where business.industry_key = 'restaurant'
  and template_module.module_key in ('bom', 'procurement')
on conflict (business_id, module_key) do nothing;

create or replace function public.seed_restaurant_service_configs_for_business()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.industry_key = 'restaurant' then
    insert into public.restaurant_service_configs (
      business_id,
      service_type,
      is_enabled,
      default_prep_minutes,
      service_fee
    )
    values
      (new.id, 'dine_in', true, 20, 0),
      (new.id, 'takeaway', true, 15, 0),
      (new.id, 'delivery', true, 30, 0)
    on conflict (business_id, service_type) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists seed_restaurant_service_configs_trigger on public.businesses;
create trigger seed_restaurant_service_configs_trigger
after insert on public.businesses
for each row execute function public.seed_restaurant_service_configs_for_business();
