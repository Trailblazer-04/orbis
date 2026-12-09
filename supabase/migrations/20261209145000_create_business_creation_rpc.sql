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
declare
  v_user_id uuid := auth.uid();
  v_business_id uuid;
  v_name text := btrim(p_name);
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
begin
  if v_user_id is null then
    raise exception 'Sign in to create a business.'
      using errcode = '42501';
  end if;

  if v_name is null or char_length(v_name) not between 2 and 120 then
    raise exception 'Business name must be between 2 and 120 characters.'
      using errcode = '22023';
  end if;

  if p_business_type is null then
    raise exception 'Choose a business type.'
      using errcode = '22023';
  end if;

  if v_description is not null and char_length(v_description) > 500 then
    raise exception 'Business description must be 500 characters or fewer.'
      using errcode = '22023';
  end if;

  insert into public.businesses (
    name,
    business_type,
    description,
    created_by
  )
  values (
    v_name,
    p_business_type,
    v_description,
    v_user_id
  )
  returning id into v_business_id;

  insert into public.business_members (business_id, user_id, role)
  values (v_business_id, v_user_id, 'owner')
  on conflict (business_id, user_id)
  do update set role = excluded.role;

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

revoke all on function public.create_business(text, public.business_type, text)
  from public, anon, authenticated;
grant execute on function public.create_business(text, public.business_type, text)
  to authenticated;
