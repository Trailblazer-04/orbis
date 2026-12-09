create type public.deliverable_status as enum (
  'draft',
  'in_progress',
  'ready_for_review',
  'changes_requested',
  'approved',
  'completed'
);

create type public.deliverable_type as enum (
  'design',
  'social_creative',
  'video',
  'copy_content',
  'presentation',
  'other'
);

create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null,
  campaign_id uuid,
  task_id uuid references public.campaign_tasks (id) on delete set null,
  title text not null check (length(trim(title)) between 2 and 160),
  description text check (description is null or length(description) <= 2000),
  deliverable_type public.deliverable_type not null default 'design',
  assigned_to uuid references public.profiles (id) on delete set null,
  due_date date,
  status public.deliverable_status not null default 'draft',
  current_version integer not null default 0 check (current_version >= 0),
  review_token uuid not null unique default gen_random_uuid(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deliverables_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete no action,
  constraint deliverables_business_campaign_fkey
    foreign key (business_id, campaign_id)
    references public.campaigns (business_id, id)
    on delete set null,
  constraint deliverables_business_id_id_key unique (business_id, id)
);

create index deliverables_business_status_idx
  on public.deliverables (business_id, status, due_date);

create index deliverables_business_campaign_idx
  on public.deliverables (business_id, campaign_id);

create trigger set_deliverables_updated_at
before update on public.deliverables
for each row execute function public.set_updated_at();

alter table public.deliverables enable row level security;

create policy "Business members can view deliverables"
on public.deliverables
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.deliverables from anon, authenticated;
grant select on table public.deliverables to authenticated;

create table public.deliverable_versions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  deliverable_id uuid not null,
  version_number integer not null check (version_number >= 1),
  notes text check (notes is null or length(notes) <= 1000),
  file_path text,
  file_name text,
  file_mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  external_url text check (external_url is null or length(external_url) <= 1000),
  submitted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint deliverable_versions_business_deliverable_fkey
    foreign key (business_id, deliverable_id)
    references public.deliverables (business_id, id)
    on delete cascade,
  constraint deliverable_versions_unique_version unique (deliverable_id, version_number),
  constraint deliverable_versions_asset_check check (
    nullif(trim(coalesce(file_path, '')), '') is not null
    or nullif(trim(coalesce(external_url, '')), '') is not null
  )
);

create index deliverable_versions_business_deliv_idx
  on public.deliverable_versions (business_id, deliverable_id, version_number desc);

alter table public.deliverable_versions enable row level security;

create policy "Business members can view deliverable versions"
on public.deliverable_versions
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.deliverable_versions from anon, authenticated;
grant select on table public.deliverable_versions to authenticated;

create table public.deliverable_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  deliverable_id uuid not null,
  version_number integer not null check (version_number >= 1),
  reviewer_name text not null check (length(trim(reviewer_name)) between 1 and 120),
  reviewer_email text check (reviewer_email is null or length(reviewer_email) <= 254),
  reviewer_role text not null check (reviewer_role in ('client', 'agency')),
  decision text not null check (decision in ('comment', 'changes_requested', 'approved')),
  comment text check (comment is null or length(comment) <= 2000),
  created_at timestamptz not null default now(),
  constraint deliverable_reviews_business_deliverable_fkey
    foreign key (business_id, deliverable_id)
    references public.deliverables (business_id, id)
    on delete cascade
);

create index deliverable_reviews_business_deliv_idx
  on public.deliverable_reviews (business_id, deliverable_id, created_at desc);

alter table public.deliverable_reviews enable row level security;

create policy "Business members can view deliverable reviews"
on public.deliverable_reviews
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.deliverable_reviews from anon, authenticated;
grant select on table public.deliverable_reviews to authenticated;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'deliverable-assets',
  'deliverable-assets',
  false,
  52428800,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'application/pdf',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
)
on conflict (id) do nothing;

create policy "Business members can view deliverable assets"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'deliverable-assets'
  and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
  and (select public.is_business_member(((storage.foldername(name))[1])::uuid))
);

create policy "Business members can upload deliverable assets"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'deliverable-assets'
  and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
  and (select public.is_business_member(((storage.foldername(name))[1])::uuid))
);

create policy "Business admins can delete deliverable assets"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'deliverable-assets'
  and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
  and (select public.is_business_admin(((storage.foldername(name))[1])::uuid))
);

create or replace function public.save_deliverable(
  p_business_id uuid,
  p_deliverable_id uuid,
  p_customer_id uuid,
  p_campaign_id uuid,
  p_task_id uuid,
  p_title text,
  p_description text,
  p_deliverable_type public.deliverable_type,
  p_assigned_to uuid,
  p_due_date date,
  p_status public.deliverable_status
)
returns public.deliverables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_deliverable public.deliverables%rowtype;
  v_title text := trim(coalesce(p_title, ''));
  v_description text := nullif(trim(coalesce(p_description, '')), '');
begin
  if v_user_id is null or not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage deliverables.'
      using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 160 then
    raise exception 'Deliverable title must be between 2 and 160 characters.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.customers as customer
    where customer.id = p_customer_id
      and customer.business_id = p_business_id
  ) then
    raise exception 'Choose a client in this business.'
      using errcode = '22023';
  end if;

  if p_campaign_id is not null and not exists (
    select 1
    from public.campaigns as campaign
    where campaign.id = p_campaign_id
      and campaign.business_id = p_business_id
  ) then
    raise exception 'Choose a campaign in this business.'
      using errcode = '22023';
  end if;

  if p_task_id is not null and not exists (
    select 1
    from public.campaign_tasks as task
    where task.id = p_task_id
      and task.business_id = p_business_id
  ) then
    raise exception 'Choose a campaign task in this business.'
      using errcode = '22023';
  end if;

  if p_assigned_to is not null and not exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = p_assigned_to
  ) then
    raise exception 'Assigned team member must belong to this workspace.'
      using errcode = '22023';
  end if;

  if p_deliverable_id is null then
    insert into public.deliverables (
      business_id,
      customer_id,
      campaign_id,
      task_id,
      title,
      description,
      deliverable_type,
      assigned_to,
      due_date,
      status,
      created_by
    )
    values (
      p_business_id,
      p_customer_id,
      p_campaign_id,
      p_task_id,
      v_title,
      v_description,
      coalesce(p_deliverable_type, 'design'),
      p_assigned_to,
      p_due_date,
      coalesce(p_status, 'draft'),
      v_user_id
    )
    returning * into v_deliverable;
  else
    update public.deliverables
    set
      customer_id = p_customer_id,
      campaign_id = p_campaign_id,
      task_id = p_task_id,
      title = v_title,
      description = v_description,
      deliverable_type = coalesce(p_deliverable_type, deliverable_type),
      assigned_to = p_assigned_to,
      due_date = p_due_date,
      status = coalesce(p_status, status)
    where id = p_deliverable_id
      and business_id = p_business_id
    returning * into v_deliverable;

    if not found then
      raise exception 'Deliverable not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_deliverable;
end;
$$;

create or replace function public.submit_deliverable_version(
  p_business_id uuid,
  p_deliverable_id uuid,
  p_notes text,
  p_file_path text,
  p_file_name text,
  p_file_mime_type text,
  p_file_size_bytes bigint,
  p_external_url text,
  p_submit_for_review boolean default true
)
returns public.deliverables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_deliverable public.deliverables%rowtype;
  v_next_version integer;
  v_file_path text := nullif(trim(coalesce(p_file_path, '')), '');
  v_external_url text := nullif(trim(coalesce(p_external_url, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  select *
  into v_deliverable
  from public.deliverables
  where id = p_deliverable_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Deliverable not found.' using errcode = 'P0002';
  end if;

  if not public.is_business_admin(p_business_id)
    and v_deliverable.assigned_to is distinct from v_user_id
  then
    raise exception 'Only admins or the assigned team member can submit deliverable versions.'
      using errcode = '42501';
  end if;

  if v_file_path is null and v_external_url is null then
    raise exception 'Attach a file or provide an external asset link.'
      using errcode = '22023';
  end if;

  v_next_version := v_deliverable.current_version + 1;

  insert into public.deliverable_versions (
    business_id,
    deliverable_id,
    version_number,
    notes,
    file_path,
    file_name,
    file_mime_type,
    file_size_bytes,
    external_url,
    submitted_by
  )
  values (
    p_business_id,
    p_deliverable_id,
    v_next_version,
    v_notes,
    v_file_path,
    nullif(trim(coalesce(p_file_name, '')), ''),
    nullif(trim(coalesce(p_file_mime_type, '')), ''),
    p_file_size_bytes,
    v_external_url,
    v_user_id
  );

  update public.deliverables
  set
    current_version = v_next_version,
    status = case
      when p_submit_for_review then 'ready_for_review'::public.deliverable_status
      when status = 'draft' then 'in_progress'::public.deliverable_status
      else status
    end
  where id = p_deliverable_id
    and business_id = p_business_id
  returning * into v_deliverable;

  if p_submit_for_review and v_deliverable.task_id is not null then
    update public.campaign_tasks
    set status = 'review'
    where id = v_deliverable.task_id
      and business_id = p_business_id;
  end if;

  return v_deliverable;
end;
$$;

create or replace function public.get_deliverable_client_review(p_review_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'id', d.id,
    'businessId', d.business_id,
    'businessName', b.name,
    'clientName', coalesce(nullif(trim(c.company_name), ''), c.name),
    'campaignName', camp.name,
    'title', d.title,
    'description', d.description,
    'deliverableType', d.deliverable_type::text,
    'dueDate', d.due_date,
    'status', d.status::text,
    'currentVersion', d.current_version,
    'versions', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', v.id,
            'versionNumber', v.version_number,
            'notes', v.notes,
            'filePath', v.file_path,
            'fileName', v.file_name,
            'fileMimeType', v.file_mime_type,
            'externalUrl', v.external_url,
            'createdAt', v.created_at
          )
          order by v.version_number desc
        )
        from public.deliverable_versions as v
        where v.deliverable_id = d.id
          and v.business_id = d.business_id
      ),
      '[]'::jsonb
    ),
    'reviews', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'versionNumber', r.version_number,
            'reviewerName', r.reviewer_name,
            'reviewerRole', r.reviewer_role,
            'decision', r.decision,
            'comment', r.comment,
            'createdAt', r.created_at
          )
          order by r.created_at desc
        )
        from public.deliverable_reviews as r
        where r.deliverable_id = d.id
          and r.business_id = d.business_id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from public.deliverables as d
  join public.businesses as b on b.id = d.business_id
  join public.customers as c on c.id = d.customer_id and c.business_id = d.business_id
  left join public.campaigns as camp on camp.id = d.campaign_id and camp.business_id = d.business_id
  where d.review_token = p_review_token;

  return v_result;
end;
$$;

create or replace function public.submit_client_deliverable_decision(
  p_review_token uuid,
  p_reviewer_name text,
  p_reviewer_email text,
  p_decision text,
  p_comment text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deliverable public.deliverables%rowtype;
  v_name text := trim(coalesce(p_reviewer_name, ''));
  v_email text := nullif(trim(coalesce(p_reviewer_email, '')), '');
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'Enter your name (up to 120 characters).'
      using errcode = '22023';
  end if;

  if p_decision not in ('comment', 'changes_requested', 'approved') then
    raise exception 'Choose a valid review decision.'
      using errcode = '22023';
  end if;

  if p_decision = 'changes_requested' and v_comment is null then
    raise exception 'Please describe the changes requested.'
      using errcode = '22023';
  end if;

  select *
  into v_deliverable
  from public.deliverables
  where review_token = p_review_token
  for update;

  if not found then
    raise exception 'Review link not found.' using errcode = 'P0002';
  end if;

  if v_deliverable.current_version < 1 then
    raise exception 'No deliverable version has been submitted yet.'
      using errcode = '22023';
  end if;

  if p_decision in ('changes_requested', 'approved')
    and v_deliverable.status <> 'ready_for_review'
  then
    raise exception 'This deliverable is not currently awaiting review.'
      using errcode = '22023';
  end if;

  insert into public.deliverable_reviews (
    business_id,
    deliverable_id,
    version_number,
    reviewer_name,
    reviewer_email,
    reviewer_role,
    decision,
    comment
  )
  values (
    v_deliverable.business_id,
    v_deliverable.id,
    v_deliverable.current_version,
    v_name,
    v_email,
    'client',
    p_decision,
    v_comment
  );

  if p_decision = 'changes_requested' then
    update public.deliverables
    set status = 'changes_requested'
    where id = v_deliverable.id;

    if v_deliverable.task_id is not null then
      update public.campaign_tasks
      set status = 'in_progress'
      where id = v_deliverable.task_id
        and business_id = v_deliverable.business_id;
    end if;
  elsif p_decision = 'approved' then
    update public.deliverables
    set status = 'approved'
    where id = v_deliverable.id;

    if v_deliverable.task_id is not null then
      update public.campaign_tasks
      set status = 'done'
      where id = v_deliverable.task_id
        and business_id = v_deliverable.business_id;
    end if;
  end if;

  return public.get_deliverable_client_review(p_review_token);
end;
$$;

create or replace function public.add_agency_deliverable_comment(
  p_business_id uuid,
  p_deliverable_id uuid,
  p_comment text
)
returns public.deliverable_reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_deliverable public.deliverables%rowtype;
  v_reviewer_name text;
  v_review public.deliverable_reviews%rowtype;
  v_comment text := trim(coalesce(p_comment, ''));
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if char_length(v_comment) not between 1 and 2000 then
    raise exception 'Comment must be between 1 and 2000 characters.'
      using errcode = '22023';
  end if;

  select *
  into v_deliverable
  from public.deliverables
  where id = p_deliverable_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Deliverable not found.' using errcode = 'P0002';
  end if;

  select coalesce(nullif(trim(full_name), ''), 'Agency team')
  into v_reviewer_name
  from public.profiles
  where id = v_user_id;

  insert into public.deliverable_reviews (
    business_id,
    deliverable_id,
    version_number,
    reviewer_name,
    reviewer_role,
    decision,
    comment
  )
  values (
    p_business_id,
    p_deliverable_id,
    greatest(v_deliverable.current_version, 1),
    coalesce(v_reviewer_name, 'Agency team'),
    'agency',
    'comment',
    v_comment
  )
  returning * into v_review;

  return v_review;
end;
$$;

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

  delete from public.deliverable_reviews where business_id = p_business_id;
  delete from public.deliverable_versions where business_id = p_business_id;
  delete from public.deliverables where business_id = p_business_id;
  delete from public.campaign_tasks where business_id = p_business_id;
  delete from public.campaigns where business_id = p_business_id;
  delete from public.time_entries where business_id = p_business_id;
  delete from public.engagement_invoices where business_id = p_business_id;
  delete from public.engagement_tasks where business_id = p_business_id;
  delete from public.engagements where business_id = p_business_id;
  delete from public.appointments where business_id = p_business_id;
  delete from public.services where business_id = p_business_id;
  delete from public.order_items where business_id = p_business_id;
  delete from public.orders where business_id = p_business_id;
  delete from public.businesses where id = p_business_id;

  if not found then
    raise exception 'Workspace not found.'
      using errcode = 'P0002';
  end if;

  return true;
end;
$$;

revoke all on function public.save_deliverable(uuid, uuid, uuid, uuid, uuid, text, text, public.deliverable_type, uuid, date, public.deliverable_status)
  from public, anon, authenticated;
revoke all on function public.submit_deliverable_version(uuid, uuid, text, text, text, text, bigint, text, boolean)
  from public, anon, authenticated;
revoke all on function public.get_deliverable_client_review(uuid)
  from public, anon, authenticated;
revoke all on function public.submit_client_deliverable_decision(uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.add_agency_deliverable_comment(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.save_deliverable(uuid, uuid, uuid, uuid, uuid, text, text, public.deliverable_type, uuid, date, public.deliverable_status)
  to authenticated;
grant execute on function public.submit_deliverable_version(uuid, uuid, text, text, text, text, bigint, text, boolean)
  to authenticated;
grant execute on function public.get_deliverable_client_review(uuid)
  to anon, authenticated;
grant execute on function public.submit_client_deliverable_decision(uuid, text, text, text, text)
  to anon, authenticated;
grant execute on function public.add_agency_deliverable_comment(uuid, uuid, text)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('deliverables', false, array['customers', 'campaigns'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('marketing_agency', 'deliverables', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'deliverables'
from public.businesses as business
where business.industry_key = 'marketing_agency'
on conflict (business_id, module_key) do nothing;
