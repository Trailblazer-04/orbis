grant update (description)
on table public.businesses
to authenticated;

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

  delete from public.order_items
  where business_id = p_business_id;

  delete from public.orders
  where business_id = p_business_id;

  delete from public.businesses
  where id = p_business_id;

  if not found then
    raise exception 'Workspace not found.'
      using errcode = 'P0002';
  end if;

  return true;
end;
$$;

revoke all on function public.delete_business(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_business(uuid)
  to authenticated;
