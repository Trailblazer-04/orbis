create table public.module_catalog (
  module_key text primary key
    check (module_key ~ '^[a-z][a-z0-9-]*$'),
  is_core boolean not null default false,
  required_module_keys text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.industry_templates (
  industry_key text primary key
    check (industry_key ~ '^[a-z][a-z0-9_]*$'),
  name text not null unique,
  description text not null,
  legacy_business_type public.business_type not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.industry_template_modules (
  industry_key text not null
    references public.industry_templates (industry_key) on delete cascade,
  module_key text not null
    references public.module_catalog (module_key) on delete restrict,
  is_available boolean not null default true,
  enabled_by_default boolean not null default false,
  primary key (industry_key, module_key),
  check (not enabled_by_default or is_available)
);

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('overview', true, '{}'),
  ('customers', false, '{}'),
  ('products', false, '{}'),
  ('inventory', false, array['products']),
  ('orders', false, array['customers', 'products']),
  ('insights', false, array['customers', 'products', 'inventory', 'orders']),
  ('command-center', false, '{}');

insert into public.industry_templates (
  industry_key,
  name,
  description,
  legacy_business_type
)
values
  ('retail', 'Retail', 'For stores and product-based businesses.', 'retail'),
  ('restaurant', 'Restaurant or food service', 'For restaurants and food service businesses.', 'restaurant'),
  ('services', 'Services', 'For service businesses using Orbis customer, product, and order tools.', 'services'),
  ('other', 'Other', 'A general-purpose workspace using Orbis core business tools.', 'other'),
  ('ecommerce', 'E-commerce', 'For online stores using Orbis product, order, and inventory tools.', 'retail'),
  ('marketing_agency', 'Marketing agency', 'A core workspace for agencies; project and campaign workflows are not included yet.', 'services'),
  ('manufacturing', 'Manufacturing', 'A core workspace for manufacturers; production and supplier workflows are not included yet.', 'other'),
  ('consulting', 'Consulting', 'A core workspace for consulting firms; engagement and time-tracking workflows are not included yet.', 'services');

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('retail', 'overview', true, true),
  ('retail', 'customers', true, true),
  ('retail', 'products', true, true),
  ('retail', 'inventory', true, true),
  ('retail', 'orders', true, true),
  ('retail', 'insights', true, true),
  ('retail', 'command-center', true, true),
  ('restaurant', 'overview', true, true),
  ('restaurant', 'customers', true, true),
  ('restaurant', 'products', true, true),
  ('restaurant', 'inventory', true, true),
  ('restaurant', 'orders', true, true),
  ('restaurant', 'insights', true, true),
  ('restaurant', 'command-center', true, true),
  ('services', 'overview', true, true),
  ('services', 'customers', true, true),
  ('services', 'products', true, true),
  ('services', 'inventory', true, true),
  ('services', 'orders', true, true),
  ('services', 'insights', true, true),
  ('services', 'command-center', true, true),
  ('other', 'overview', true, true),
  ('other', 'customers', true, true),
  ('other', 'products', true, true),
  ('other', 'inventory', true, true),
  ('other', 'orders', true, true),
  ('other', 'insights', true, true),
  ('other', 'command-center', true, true),
  ('ecommerce', 'overview', true, true),
  ('ecommerce', 'customers', true, true),
  ('ecommerce', 'products', true, true),
  ('ecommerce', 'inventory', true, true),
  ('ecommerce', 'orders', true, true),
  ('ecommerce', 'insights', true, true),
  ('ecommerce', 'command-center', true, true),
  ('marketing_agency', 'overview', true, true),
  ('marketing_agency', 'customers', true, true),
  ('marketing_agency', 'command-center', true, true),
  ('manufacturing', 'overview', true, true),
  ('manufacturing', 'customers', true, true),
  ('manufacturing', 'products', true, true),
  ('manufacturing', 'inventory', true, true),
  ('manufacturing', 'command-center', true, true),
  ('consulting', 'overview', true, true),
  ('consulting', 'customers', true, true),
  ('consulting', 'command-center', true, true);

alter table public.businesses
  add column industry_key text;

update public.businesses
set industry_key = business_type::text;

alter table public.businesses
  alter column industry_key set default 'other',
  alter column industry_key set not null,
  add constraint businesses_industry_key_fkey
    foreign key (industry_key)
    references public.industry_templates (industry_key)
    on update cascade
    on delete restrict;

create index businesses_industry_key_idx
  on public.businesses (industry_key);

create table public.business_modules (
  business_id uuid not null
    references public.businesses (id) on delete cascade,
  module_key text not null
    references public.module_catalog (module_key) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (business_id, module_key)
);

create index business_modules_module_key_idx
  on public.business_modules (module_key, business_id);

insert into public.business_modules (business_id, module_key)
select business.id, template_module.module_key
from public.businesses as business
join public.industry_template_modules as template_module
  on template_module.industry_key = business.industry_key
  and template_module.is_available
  and template_module.enabled_by_default;

alter table public.module_catalog enable row level security;
alter table public.industry_templates enable row level security;
alter table public.industry_template_modules enable row level security;
alter table public.business_modules enable row level security;

create policy "Authenticated users can view active module definitions"
on public.module_catalog
for select
to authenticated
using (is_active);

create policy "Authenticated users can view active industry templates"
on public.industry_templates
for select
to authenticated
using (is_active);

create policy "Authenticated users can view industry module templates"
on public.industry_template_modules
for select
to authenticated
using (
  exists (
    select 1
    from public.industry_templates as template
    where template.industry_key = industry_template_modules.industry_key
      and template.is_active
  )
);

create policy "Business members can view their enabled modules"
on public.business_modules
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table
  public.module_catalog,
  public.industry_templates,
  public.industry_template_modules,
  public.business_modules
from anon, authenticated;

grant select on table
  public.module_catalog,
  public.industry_templates,
  public.industry_template_modules,
  public.business_modules
to authenticated;

grant select on table
  public.module_catalog,
  public.industry_templates,
  public.industry_template_modules,
  public.business_modules
to service_role;

revoke insert on table public.businesses from authenticated;
revoke insert (name, business_type, description)
  on table public.businesses
  from authenticated;

create or replace function public.create_business_for_industry(
  p_name text,
  p_industry_key text,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_business_id uuid;
  v_name text := btrim(p_name);
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_template public.industry_templates%rowtype;
begin
  if v_user_id is null then
    raise exception 'Sign in to create a business.'
      using errcode = '42501';
  end if;

  if v_name is null or char_length(v_name) not between 2 and 120 then
    raise exception 'Business name must be between 2 and 120 characters.'
      using errcode = '22023';
  end if;

  if v_description is not null and char_length(v_description) > 500 then
    raise exception 'Business description must be 500 characters or fewer.'
      using errcode = '22023';
  end if;

  select *
  into v_template
  from public.industry_templates as template
  where template.industry_key = p_industry_key
    and template.is_active;

  if not found then
    raise exception 'Choose a supported industry.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.industry_template_modules as template_module
    join public.module_catalog as module
      on module.module_key = template_module.module_key
    where template_module.industry_key = p_industry_key
      and template_module.is_available
      and template_module.enabled_by_default
      and module.is_core
  ) then
    raise exception 'The selected industry template is missing its required core module.'
      using errcode = '55000';
  end if;

  if exists (
    select 1
    from public.industry_template_modules as template_module
    join public.module_catalog as module
      on module.module_key = template_module.module_key
    cross join lateral unnest(module.required_module_keys)
      as requirement(module_key)
    where template_module.industry_key = p_industry_key
      and template_module.is_available
      and template_module.enabled_by_default
      and not exists (
        select 1
        from public.industry_template_modules as required_module
        where required_module.industry_key = p_industry_key
          and required_module.module_key = requirement.module_key
          and required_module.is_available
          and required_module.enabled_by_default
      )
  ) then
    raise exception 'The selected industry template has incomplete module requirements.'
      using errcode = '55000';
  end if;

  insert into public.businesses (
    name,
    business_type,
    description,
    created_by,
    industry_key
  )
  values (
    v_name,
    v_template.legacy_business_type,
    v_description,
    v_user_id,
    v_template.industry_key
  )
  returning id into v_business_id;

  insert into public.business_members (business_id, user_id, role)
  values (v_business_id, v_user_id, 'owner')
  on conflict (business_id, user_id)
  do update set role = excluded.role;

  insert into public.business_modules (business_id, module_key)
  select v_business_id, template_module.module_key
  from public.industry_template_modules as template_module
  where template_module.industry_key = p_industry_key
    and template_module.is_available
    and template_module.enabled_by_default;

  if not exists (
    select 1
    from public.business_members as member
    where member.business_id = v_business_id
      and member.user_id = v_user_id
      and member.role = 'owner'
  ) then
    raise exception 'The business owner membership could not be created.'
      using errcode = '55000';
  end if;

  return v_business_id;
end;
$$;

create or replace function public.create_business(
  p_name text,
  p_business_type public.business_type,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_business_type is null then
    raise exception 'Choose a business type.'
      using errcode = '22023';
  end if;

  return public.create_business_for_industry(
    p_name,
    p_business_type::text,
    p_description
  );
end;
$$;

create or replace function public.set_business_module_enabled(
  p_business_id uuid,
  p_module_key text,
  p_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_industry_key text;
  v_required_modules text[];
  v_is_core boolean;
begin
  if auth.uid() is null
    or not public.is_business_admin(p_business_id)
  then
    raise exception 'Only business owners and admins can manage modules.'
      using errcode = '42501';
  end if;

  if p_enabled is null then
    raise exception 'Choose whether to enable or disable the module.'
      using errcode = '22023';
  end if;

  select business.industry_key
  into v_industry_key
  from public.businesses as business
  where business.id = p_business_id;

  if not found then
    raise exception 'Business not found.'
      using errcode = 'P0002';
  end if;

  select module.required_module_keys, module.is_core
  into v_required_modules, v_is_core
  from public.module_catalog as module
  where module.module_key = p_module_key
    and module.is_active;

  if not found then
    raise exception 'This module is not available in Orbis.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.industry_template_modules as template_module
    where template_module.industry_key = v_industry_key
      and template_module.module_key = p_module_key
      and template_module.is_available
  ) then
    raise exception 'This module is not available for this industry.'
      using errcode = '22023';
  end if;

  if p_enabled then
    if exists (
      select 1
      from unnest(v_required_modules) as requirement(module_key)
      where not exists (
        select 1
        from public.business_modules as enabled_module
        join public.industry_template_modules as required_template_module
          on required_template_module.industry_key = v_industry_key
          and required_template_module.module_key = enabled_module.module_key
          and required_template_module.is_available
        where enabled_module.business_id = p_business_id
          and enabled_module.module_key = requirement.module_key
      )
    ) then
      raise exception 'Enable the module requirements first.'
        using errcode = '22023';
    end if;

    insert into public.business_modules (business_id, module_key)
    values (p_business_id, p_module_key)
    on conflict (business_id, module_key) do nothing;
    return true;
  end if;

  if v_is_core then
    raise exception 'The core Overview module cannot be disabled.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.module_catalog as dependent
    join public.business_modules as enabled_module
      on enabled_module.business_id = p_business_id
      and enabled_module.module_key = dependent.module_key
    where p_module_key = any(dependent.required_module_keys)
  ) then
    raise exception 'Disable dependent modules before disabling this module.'
      using errcode = '22023';
  end if;

  delete from public.business_modules
  where business_id = p_business_id
    and module_key = p_module_key;

  return false;
end;
$$;

revoke all on function public.create_business_for_industry(text, text, text)
  from public, anon, authenticated;
revoke all on function public.create_business(text, public.business_type, text)
  from public, anon, authenticated;
revoke all on function public.set_business_module_enabled(uuid, text, boolean)
  from public, anon, authenticated;

grant execute on function public.create_business_for_industry(text, text, text)
  to authenticated;
grant execute on function public.create_business(text, public.business_type, text)
  to authenticated;
grant execute on function public.set_business_module_enabled(uuid, text, boolean)
  to authenticated;
