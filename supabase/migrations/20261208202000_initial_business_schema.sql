do $$
begin
  if not exists (
    select 1
    from pg_type as type_record
    join pg_namespace as schema_record
      on schema_record.oid = type_record.typnamespace
    where schema_record.nspname = 'public'
      and type_record.typname = 'business_role'
  ) then
    create type public.business_role as enum ('owner', 'admin', 'member');
  end if;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_by uuid not null default auth.uid()
    references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.business_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index business_members_user_id_idx on public.business_members (user_id);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger set_businesses_updated_at
before update on public.businesses
for each row execute function public.set_updated_at();

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

create function public.add_business_creator_as_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end;
$$;

create trigger on_business_created
after insert on public.businesses
for each row execute function public.add_business_creator_as_owner();

create function public.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = (select auth.uid())
  );
$$;

create function public.is_business_admin(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = (select auth.uid())
      and member.role in ('owner', 'admin')
  );
$$;

create function public.is_business_owner(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = (select auth.uid())
      and member.role = 'owner'
  );
$$;

create function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_profile_id = (select auth.uid())
    or exists (
      select 1
      from public.business_members as viewer
      join public.business_members as target
        on target.business_id = viewer.business_id
      where viewer.user_id = (select auth.uid())
        and target.user_id = p_profile_id
    );
$$;

revoke all on function public.set_updated_at() from public;
revoke all on function public.create_profile_for_new_user() from public;
revoke all on function public.add_business_creator_as_owner() from public;
revoke all on function public.is_business_member(uuid) from public;
revoke all on function public.is_business_admin(uuid) from public;
revoke all on function public.is_business_owner(uuid) from public;
revoke all on function public.can_view_profile(uuid) from public;
grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_admin(uuid) to authenticated;
grant execute on function public.is_business_owner(uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;

create policy "Profiles are visible to self and business colleagues"
on public.profiles
for select
to authenticated
using ((select public.can_view_profile(id)));

create policy "Users can update their own profile"
on public.profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Members can view their businesses"
on public.businesses
for select
to authenticated
using ((select public.is_business_member(id)));

create policy "Users can create businesses for themselves"
on public.businesses
for insert
to authenticated
with check (created_by = (select auth.uid()));

create policy "Owners and admins can update their businesses"
on public.businesses
for update
to authenticated
using ((select public.is_business_admin(id)))
with check ((select public.is_business_admin(id)));

create policy "Owners can delete their businesses"
on public.businesses
for delete
to authenticated
using ((select public.is_business_owner(id)));

create policy "Members can view business memberships"
on public.business_members
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Owners and admins can add business members"
on public.business_members
for insert
to authenticated
with check (
  role in ('admin', 'member')
  and (select public.is_business_admin(business_id))
);

create policy "Owners and admins can change non-owner roles"
on public.business_members
for update
to authenticated
using (
  role <> 'owner'
  and (select public.is_business_admin(business_id))
)
with check (
  role <> 'owner'
  and (select public.is_business_admin(business_id))
);

create policy "Owners and admins can remove non-owner members"
on public.business_members
for delete
to authenticated
using (
  role <> 'owner'
  and (select public.is_business_admin(business_id))
);

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.businesses from anon, authenticated;
revoke all on table public.business_members from anon, authenticated;

grant select on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

grant select, delete on table public.businesses to authenticated;
grant insert (name) on table public.businesses to authenticated;
grant update (name) on table public.businesses to authenticated;

grant select, delete on table public.business_members to authenticated;
grant insert (business_id, user_id, role) on table public.business_members to authenticated;
grant update (role) on table public.business_members to authenticated;
