create type public.business_type as enum (
  'retail',
  'restaurant',
  'services',
  'other'
);

alter table public.businesses
  add column business_type public.business_type not null default 'other',
  add column description text,
  add constraint businesses_description_length_check
    check (description is null or length(description) <= 500);

grant insert (business_type, description)
on table public.businesses
to authenticated;
