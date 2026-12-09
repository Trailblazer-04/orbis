create table public.business_invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  email text not null check (
    length(trim(email)) between 3 and 254
    and position('@' in email) > 1
  ),
  role public.business_role not null default 'member' check (
    role in ('admin', 'member')
  ),
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'revoked')
  ),
  invited_by uuid references public.profiles (id) on delete set null,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index business_invitations_pending_email_idx
  on public.business_invitations (business_id, lower(email))
  where status = 'pending';

create index business_invitations_business_created_idx
  on public.business_invitations (business_id, created_at desc);

create trigger set_business_invitations_updated_at
before update on public.business_invitations
for each row execute function public.set_updated_at();

alter table public.business_invitations enable row level security;

create policy "Business members can view workspace invitations"
on public.business_invitations
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can create workspace invitations"
on public.business_invitations
for insert
to authenticated
with check (
  role in ('admin', 'member')
  and status = 'pending'
  and (select public.is_business_admin(business_id))
);

create policy "Business admins can update workspace invitations"
on public.business_invitations
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can delete workspace invitations"
on public.business_invitations
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.business_invitations from anon, authenticated;
grant select, delete on table public.business_invitations to authenticated;
grant insert (business_id, email, role, invited_by)
  on table public.business_invitations
  to authenticated;
grant update (status, role, expires_at)
  on table public.business_invitations
  to authenticated;

create or replace function public.get_business_team_members(p_business_id uuid)
returns table (
  user_id uuid,
  full_name text,
  email text,
  role public.business_role,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    member.user_id,
    profile.full_name,
    auth_user.email::text,
    member.role,
    member.created_at as joined_at
  from public.business_members as member
  join public.profiles as profile
    on profile.id = member.user_id
  join auth.users as auth_user
    on auth_user.id = member.user_id
  where member.business_id = p_business_id
  order by
    case member.role
      when 'owner' then 1
      when 'admin' then 2
      else 3
    end,
    member.created_at asc;
end;
$$;

create or replace function public.get_business_invitation_preview(p_token uuid)
returns table (
  invitation_id uuid,
  business_id uuid,
  business_name text,
  email text,
  role public.business_role,
  status text,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select
    invitation.id as invitation_id,
    invitation.business_id,
    business.name as business_name,
    invitation.email,
    invitation.role,
    invitation.status,
    invitation.expires_at
  from public.business_invitations as invitation
  join public.businesses as business
    on business.id = invitation.business_id
  where invitation.token = p_token;
end;
$$;

create or replace function public.accept_business_invitation(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_invitation public.business_invitations%rowtype;
begin
  if v_user_id is null then
    raise exception 'Sign in to accept this invitation.'
      using errcode = '42501';
  end if;

  select lower(auth_user.email)
  into v_user_email
  from auth.users as auth_user
  where auth_user.id = v_user_id;

  select *
  into v_invitation
  from public.business_invitations as invitation
  where invitation.token = p_token
  for update;

  if not found then
    raise exception 'This invitation link is invalid.'
      using errcode = 'P0002';
  end if;

  if v_invitation.status <> 'pending' then
    raise exception 'This invitation has already been %.', v_invitation.status
      using errcode = '22023';
  end if;

  if v_invitation.expires_at <= now() then
    raise exception 'This invitation has expired. Ask a workspace owner or admin for a new invite.'
      using errcode = '22023';
  end if;

  if v_user_email is null or lower(v_invitation.email) <> v_user_email then
    raise exception 'This invitation was sent to %. Sign in with that email address to accept it.',
      v_invitation.email
      using errcode = '42501';
  end if;

  insert into public.business_members (business_id, user_id, role)
  values (v_invitation.business_id, v_user_id, v_invitation.role)
  on conflict (business_id, user_id) do nothing;

  update public.business_invitations
  set
    status = 'accepted',
    accepted_by = v_user_id,
    accepted_at = now()
  where id = v_invitation.id;

  return v_invitation.business_id;
end;
$$;

revoke all on function public.get_business_team_members(uuid)
  from public, anon, authenticated;
revoke all on function public.get_business_invitation_preview(uuid)
  from public, anon, authenticated;
revoke all on function public.accept_business_invitation(uuid)
  from public, anon, authenticated;

grant execute on function public.get_business_team_members(uuid)
  to authenticated;
grant execute on function public.get_business_invitation_preview(uuid)
  to anon, authenticated;
grant execute on function public.accept_business_invitation(uuid)
  to authenticated;
