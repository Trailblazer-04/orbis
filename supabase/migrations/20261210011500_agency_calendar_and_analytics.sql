create type public.content_status as enum (
  'planned',
  'in_progress',
  'ready_for_review',
  'approved',
  'scheduled',
  'published'
);

create table public.content_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null,
  campaign_id uuid,
  deliverable_id uuid,
  task_id uuid references public.campaign_tasks (id) on delete set null,
  title text not null check (length(trim(title)) between 2 and 160),
  caption text check (caption is null or length(caption) <= 2000),
  channel text not null check (length(trim(channel)) between 1 and 60),
  publish_date date not null,
  publish_time time,
  assigned_to uuid references public.profiles (id) on delete set null,
  status public.content_status not null default 'planned',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_posts_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete no action,
  constraint content_posts_business_campaign_fkey
    foreign key (business_id, campaign_id)
    references public.campaigns (business_id, id)
    on delete set null,
  constraint content_posts_business_deliverable_fkey
    foreign key (business_id, deliverable_id)
    references public.deliverables (business_id, id)
    on delete set null
);

create index content_posts_business_date_idx
  on public.content_posts (business_id, publish_date asc, publish_time asc);

create index content_posts_business_status_idx
  on public.content_posts (business_id, status, publish_date);

create trigger set_content_posts_updated_at
before update on public.content_posts
for each row execute function public.set_updated_at();

alter table public.content_posts enable row level security;

create policy "Business members can view content posts"
on public.content_posts
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can delete content posts"
on public.content_posts
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.content_posts from anon, authenticated;
grant select, delete on table public.content_posts to authenticated;

create table public.campaign_channel_metrics (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid not null,
  channel text not null check (length(trim(channel)) between 1 and 60),
  metric_date date not null default current_date,
  impressions bigint not null default 0 check (impressions >= 0),
  reach bigint not null default 0 check (reach >= 0),
  engagement bigint not null default 0 check (engagement >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  conversions integer not null default 0 check (conversions >= 0),
  spend numeric(12, 2) not null default 0 check (spend >= 0),
  attributed_revenue numeric(12, 2) not null default 0 check (attributed_revenue >= 0),
  source text not null default 'manual' check (source in ('manual', 'synced')),
  notes text check (notes is null or length(notes) <= 500),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_channel_metrics_business_campaign_fkey
    foreign key (business_id, campaign_id)
    references public.campaigns (business_id, id)
    on delete cascade
);

create index campaign_channel_metrics_business_date_idx
  on public.campaign_channel_metrics (business_id, metric_date desc, created_at desc);

create index campaign_channel_metrics_business_campaign_idx
  on public.campaign_channel_metrics (business_id, campaign_id, channel);

create trigger set_campaign_channel_metrics_updated_at
before update on public.campaign_channel_metrics
for each row execute function public.set_updated_at();

alter table public.campaign_channel_metrics enable row level security;

create policy "Business members can view campaign metrics"
on public.campaign_channel_metrics
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can delete campaign metrics"
on public.campaign_channel_metrics
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.campaign_channel_metrics from anon, authenticated;
grant select, delete on table public.campaign_channel_metrics to authenticated;

create or replace function public.save_content_post(
  p_business_id uuid,
  p_post_id uuid,
  p_customer_id uuid,
  p_campaign_id uuid,
  p_deliverable_id uuid,
  p_task_id uuid,
  p_title text,
  p_caption text,
  p_channel text,
  p_publish_date date,
  p_publish_time time,
  p_assigned_to uuid,
  p_status public.content_status
)
returns public.content_posts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.content_posts%rowtype;
  v_title text := trim(coalesce(p_title, ''));
  v_caption text := nullif(trim(coalesce(p_caption, '')), '');
  v_channel text := trim(coalesce(p_channel, ''));
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage content posts.'
      using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 160 then
    raise exception 'Post title must be between 2 and 160 characters.'
      using errcode = '22023';
  end if;

  if char_length(v_channel) not between 1 and 60 then
    raise exception 'Choose a valid marketing channel.'
      using errcode = '22023';
  end if;

  if p_publish_date is null then
    raise exception 'Choose a publish date.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.customers as c
    where c.id = p_customer_id and c.business_id = p_business_id
  ) then
    raise exception 'Choose a client in this business.'
      using errcode = '22023';
  end if;

  if p_campaign_id is not null and not exists (
    select 1 from public.campaigns as camp
    where camp.id = p_campaign_id and camp.business_id = p_business_id
  ) then
    raise exception 'Choose a campaign in this business.'
      using errcode = '22023';
  end if;

  if p_deliverable_id is not null and not exists (
    select 1 from public.deliverables as d
    where d.id = p_deliverable_id and d.business_id = p_business_id
  ) then
    raise exception 'Choose a deliverable in this business.'
      using errcode = '22023';
  end if;

  if p_task_id is not null and not exists (
    select 1 from public.campaign_tasks as t
    where t.id = p_task_id and t.business_id = p_business_id
  ) then
    raise exception 'Choose a task in this business.'
      using errcode = '22023';
  end if;

  if p_assigned_to is not null and not exists (
    select 1 from public.business_members as m
    where m.business_id = p_business_id and m.user_id = p_assigned_to
  ) then
    raise exception 'Assigned team member must belong to this workspace.'
      using errcode = '22023';
  end if;

  if p_post_id is null then
    insert into public.content_posts (
      business_id,
      customer_id,
      campaign_id,
      deliverable_id,
      task_id,
      title,
      caption,
      channel,
      publish_date,
      publish_time,
      assigned_to,
      status
    )
    values (
      p_business_id,
      p_customer_id,
      p_campaign_id,
      p_deliverable_id,
      p_task_id,
      v_title,
      v_caption,
      v_channel,
      p_publish_date,
      p_publish_time,
      p_assigned_to,
      coalesce(p_status, 'planned')
    )
    returning * into v_post;
  else
    update public.content_posts
    set
      customer_id = p_customer_id,
      campaign_id = p_campaign_id,
      deliverable_id = p_deliverable_id,
      task_id = p_task_id,
      title = v_title,
      caption = v_caption,
      channel = v_channel,
      publish_date = p_publish_date,
      publish_time = p_publish_time,
      assigned_to = p_assigned_to,
      status = coalesce(p_status, status)
    where id = p_post_id
      and business_id = p_business_id
    returning * into v_post;

    if not found then
      raise exception 'Content post not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_post;
end;
$$;

create or replace function public.update_content_post_status(
  p_business_id uuid,
  p_post_id uuid,
  p_status public.content_status
)
returns public.content_posts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_post public.content_posts%rowtype;
begin
  if v_user_id is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  select *
  into v_post
  from public.content_posts
  where id = p_post_id
    and business_id = p_business_id
  for update;

  if not found then
    raise exception 'Content post not found.' using errcode = 'P0002';
  end if;

  if not public.is_business_admin(p_business_id)
    and v_post.assigned_to is distinct from v_user_id
  then
    raise exception 'You can only update the status of posts assigned to you.'
      using errcode = '42501';
  end if;

  update public.content_posts
  set status = p_status
  where id = p_post_id
    and business_id = p_business_id
  returning * into v_post;

  return v_post;
end;
$$;

create or replace function public.save_campaign_metric(
  p_business_id uuid,
  p_metric_id uuid,
  p_campaign_id uuid,
  p_channel text,
  p_metric_date date,
  p_impressions bigint,
  p_reach bigint,
  p_engagement bigint,
  p_clicks bigint,
  p_conversions integer,
  p_spend numeric,
  p_attributed_revenue numeric,
  p_notes text
)
returns public.campaign_channel_metrics
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_metric public.campaign_channel_metrics%rowtype;
  v_channel text := trim(coalesce(p_channel, ''));
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if v_user_id is null or not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can record campaign analytics.'
      using errcode = '42501';
  end if;

  if char_length(v_channel) not between 1 and 60 then
    raise exception 'Choose a valid marketing channel.'
      using errcode = '22023';
  end if;

  if p_metric_date is null then
    raise exception 'Choose a metric date.'
      using errcode = '22023';
  end if;

  if p_impressions < 0 or p_reach < 0 or p_engagement < 0 or p_clicks < 0
    or p_conversions < 0 or p_spend < 0 or p_attributed_revenue < 0
  then
    raise exception 'Performance metrics cannot be negative.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.campaigns as camp
    where camp.id = p_campaign_id and camp.business_id = p_business_id
  ) then
    raise exception 'Choose a campaign in this business.'
      using errcode = '22023';
  end if;

  if p_metric_id is null then
    insert into public.campaign_channel_metrics (
      business_id,
      campaign_id,
      channel,
      metric_date,
      impressions,
      reach,
      engagement,
      clicks,
      conversions,
      spend,
      attributed_revenue,
      source,
      notes,
      recorded_by
    )
    values (
      p_business_id,
      p_campaign_id,
      v_channel,
      p_metric_date,
      p_impressions,
      p_reach,
      p_engagement,
      p_clicks,
      p_conversions,
      p_spend,
      p_attributed_revenue,
      'manual',
      v_notes,
      v_user_id
    )
    returning * into v_metric;
  else
    update public.campaign_channel_metrics
    set
      campaign_id = p_campaign_id,
      channel = v_channel,
      metric_date = p_metric_date,
      impressions = p_impressions,
      reach = p_reach,
      engagement = p_engagement,
      clicks = p_clicks,
      conversions = p_conversions,
      spend = p_spend,
      attributed_revenue = p_attributed_revenue,
      notes = v_notes
    where id = p_metric_id
      and business_id = p_business_id
    returning * into v_metric;

    if not found then
      raise exception 'Metric entry not found.' using errcode = 'P0002';
    end if;
  end if;

  return v_metric;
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

  delete from public.campaign_channel_metrics where business_id = p_business_id;
  delete from public.content_posts where business_id = p_business_id;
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

revoke all on function public.save_content_post(uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, date, time, uuid, public.content_status)
  from public, anon, authenticated;
revoke all on function public.update_content_post_status(uuid, uuid, public.content_status)
  from public, anon, authenticated;
revoke all on function public.save_campaign_metric(uuid, uuid, uuid, text, date, bigint, bigint, bigint, bigint, integer, numeric, numeric, text)
  from public, anon, authenticated;

grant execute on function public.save_content_post(uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, date, time, uuid, public.content_status)
  to authenticated;
grant execute on function public.update_content_post_status(uuid, uuid, public.content_status)
  to authenticated;
grant execute on function public.save_campaign_metric(uuid, uuid, uuid, text, date, bigint, bigint, bigint, bigint, integer, numeric, numeric, text)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('content-calendar', false, array['customers', 'campaigns']),
  ('campaign-analytics', false, array['campaigns'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('marketing_agency', 'content-calendar', true, true),
  ('marketing_agency', 'campaign-analytics', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, template_module.module_key
from public.businesses as business
join public.industry_template_modules as template_module
  on template_module.industry_key = business.industry_key
  and template_module.is_available
  and template_module.enabled_by_default
where business.industry_key = 'marketing_agency'
on conflict (business_id, module_key) do nothing;
