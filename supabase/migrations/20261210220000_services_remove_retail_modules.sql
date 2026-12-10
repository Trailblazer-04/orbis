-- Forward-only migration: remove retail modules (products, inventory, orders)
-- from the Services industry template and existing Services workspaces.
-- Keeps Overview, Customers, Services, Appointments, Insights, and AI Command Center.

delete from public.industry_template_modules
where industry_key = 'services'
  and module_key in ('products', 'inventory', 'orders');

delete from public.business_modules as bm
using public.businesses as b
where bm.business_id = b.id
  and b.industry_key = 'services'
  and bm.module_key in ('products', 'inventory', 'orders');

notify pgrst, 'reload schema';
