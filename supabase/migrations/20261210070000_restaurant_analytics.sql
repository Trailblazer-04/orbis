-- Restaurant Analytics & Performance Dashboard module registration

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('restaurant-analytics', false, array['orders', 'products', 'inventory'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('restaurant', 'restaurant-analytics', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'restaurant-analytics'
from public.businesses as business
where business.industry_key = 'restaurant'
on conflict (business_id, module_key) do nothing;
