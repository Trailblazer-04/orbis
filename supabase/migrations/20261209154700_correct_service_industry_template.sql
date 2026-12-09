update public.industry_templates
set description =
  'For client-based service businesses. Customer management is available; service offerings, bookings, projects, tasks, and billing workflows are not implemented yet.'
where industry_key = 'services';

update public.industry_template_modules
set
  is_available = module_key in ('overview', 'customers'),
  enabled_by_default = module_key in ('overview', 'customers')
where industry_key = 'services';

delete from public.business_modules as enabled_module
using public.businesses as business
where enabled_module.business_id = business.id
  and business.industry_key = 'services'
  and enabled_module.module_key not in (
    'overview',
    'customers'
  );
