create type public.appointment_status as enum (
  'pending',
  'confirmed',
  'completed',
  'cancelled',
  'no_show'
);

create sequence public.appointment_number_seq start with 100001;

create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  category text not null check (length(trim(category)) between 1 and 60),
  description text,
  price numeric(12, 2) not null check (price >= 0),
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint services_description_length_check
    check (description is null or length(description) <= 1000),
  constraint services_business_id_id_key unique (business_id, id)
);

create index services_business_created_at_idx
  on public.services (business_id, created_at desc);

create trigger set_services_updated_at
before update on public.services
for each row execute function public.set_updated_at();

alter table public.services enable row level security;

create policy "Business members can view their services"
on public.services
for select
to authenticated
using ((select public.is_business_member(business_id)));

create policy "Business admins can add services"
on public.services
for insert
to authenticated
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can update their services"
on public.services
for update
to authenticated
using ((select public.is_business_admin(business_id)))
with check ((select public.is_business_admin(business_id)));

create policy "Business admins can delete their services"
on public.services
for delete
to authenticated
using ((select public.is_business_admin(business_id)));

revoke all on table public.services from anon, authenticated;
grant select, delete on table public.services to authenticated;
grant insert (business_id, name, category, description, price, duration_minutes, is_active)
  on table public.services
  to authenticated;
grant update (name, category, description, price, duration_minutes, is_active)
  on table public.services
  to authenticated;

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  appointment_number text not null unique
    default ('APT-' || nextval('public.appointment_number_seq')::text),
  customer_id uuid not null,
  customer_name text not null,
  customer_email text,
  customer_phone text,
  service_id uuid not null,
  service_name text not null,
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  price numeric(12, 2) not null check (price >= 0),
  assigned_to uuid references public.profiles (id) on delete set null,
  scheduled_date date not null,
  start_time time not null,
  status public.appointment_status not null default 'pending',
  amount_paid numeric(12, 2) not null default 0
    check (amount_paid >= 0 and amount_paid <= price),
  payment_status public.payment_status not null default 'unpaid',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_business_customer_fkey
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete no action,
  constraint appointments_business_service_fkey
    foreign key (business_id, service_id)
    references public.services (business_id, id)
    on delete no action,
  constraint appointments_notes_length_check
    check (notes is null or length(notes) <= 1000)
);

create index appointments_business_schedule_idx
  on public.appointments (business_id, scheduled_date desc, start_time asc);

create index appointments_business_status_idx
  on public.appointments (business_id, status, scheduled_date);

create index appointments_business_assigned_idx
  on public.appointments (business_id, assigned_to, scheduled_date);

create trigger set_appointments_updated_at
before update on public.appointments
for each row execute function public.set_updated_at();

alter table public.appointments enable row level security;

create policy "Business members can view their appointments"
on public.appointments
for select
to authenticated
using ((select public.is_business_member(business_id)));

revoke all on table public.appointments from anon, authenticated;
grant select on table public.appointments to authenticated;
revoke all on sequence public.appointment_number_seq from public, anon, authenticated;

create or replace function public.save_appointment(
  p_business_id uuid,
  p_appointment_id uuid,
  p_customer_id uuid,
  p_service_id uuid,
  p_assigned_to uuid,
  p_scheduled_date date,
  p_start_time time,
  p_amount_paid numeric,
  p_notes text
)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers%rowtype;
  v_service public.services%rowtype;
  v_existing public.appointments%rowtype;
  v_appointment public.appointments%rowtype;
  v_payment_status public.payment_status;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage appointments.'
      using errcode = '42501';
  end if;

  if p_scheduled_date is null or p_start_time is null then
    raise exception 'Choose a valid appointment date and start time.'
      using errcode = '22023';
  end if;

  if p_amount_paid is null or p_amount_paid < 0
    or p_amount_paid <> round(p_amount_paid, 2)
  then
    raise exception 'Enter a valid amount paid with up to 2 decimals.'
      using errcode = '22023';
  end if;

  if v_notes is not null and char_length(v_notes) > 1000 then
    raise exception 'Notes must be 1000 characters or fewer.'
      using errcode = '22023';
  end if;

  if p_appointment_id is not null then
    select *
    into v_existing
    from public.appointments as existing_appointment
    where existing_appointment.id = p_appointment_id
      and existing_appointment.business_id = p_business_id
    for update;

    if not found then
      raise exception 'Appointment not found.' using errcode = 'P0002';
    end if;

    if v_existing.status not in ('pending', 'confirmed') then
      raise exception 'Only pending or confirmed appointments can be edited.'
        using errcode = '22023';
    end if;
  end if;

  select *
  into v_customer
  from public.customers as customer
  where customer.id = p_customer_id
    and customer.business_id = p_business_id;

  if not found then
    raise exception 'Choose a customer in this business.'
      using errcode = '22023';
  end if;

  select *
  into v_service
  from public.services as service
  where service.id = p_service_id
    and service.business_id = p_business_id;

  if not found then
    raise exception 'Choose a service in this business.'
      using errcode = '22023';
  end if;

  if p_appointment_id is null and not v_service.is_active then
    raise exception 'This service is currently inactive.'
      using errcode = '22023';
  end if;

  if p_assigned_to is not null then
    if not exists (
      select 1
      from public.business_members as member
      where member.business_id = p_business_id
        and member.user_id = p_assigned_to
    ) then
      raise exception 'Assigned staff member must belong to this workspace.'
        using errcode = '22023';
    end if;
  end if;

  if p_amount_paid > v_service.price then
    raise exception 'Amount paid cannot exceed the service price.'
      using errcode = '22023';
  end if;

  if v_service.price = 0 or p_amount_paid = v_service.price then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  if p_appointment_id is null then
    insert into public.appointments (
      business_id,
      customer_id,
      customer_name,
      customer_email,
      customer_phone,
      service_id,
      service_name,
      duration_minutes,
      price,
      assigned_to,
      scheduled_date,
      start_time,
      amount_paid,
      payment_status,
      notes
    )
    values (
      p_business_id,
      v_customer.id,
      v_customer.name,
      v_customer.email,
      v_customer.phone,
      v_service.id,
      v_service.name,
      v_service.duration_minutes,
      v_service.price,
      p_assigned_to,
      p_scheduled_date,
      p_start_time,
      p_amount_paid,
      v_payment_status,
      v_notes
    )
    returning * into v_appointment;
  else
    update public.appointments
    set
      customer_id = v_customer.id,
      customer_name = v_customer.name,
      customer_email = v_customer.email,
      customer_phone = v_customer.phone,
      service_id = v_service.id,
      service_name = v_service.name,
      duration_minutes = v_service.duration_minutes,
      price = v_service.price,
      assigned_to = p_assigned_to,
      scheduled_date = p_scheduled_date,
      start_time = p_start_time,
      amount_paid = p_amount_paid,
      payment_status = v_payment_status,
      notes = v_notes
    where id = p_appointment_id
      and business_id = p_business_id
    returning * into v_appointment;
  end if;

  return v_appointment;
end;
$$;

create or replace function public.update_appointment_status(
  p_business_id uuid,
  p_appointment_id uuid,
  p_status public.appointment_status,
  p_amount_paid numeric
)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments%rowtype;
  v_payment_status public.payment_status;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only business owners and admins can manage appointments.'
      using errcode = '42501';
  end if;

  if p_amount_paid is null or p_amount_paid < 0
    or p_amount_paid <> round(p_amount_paid, 2)
  then
    raise exception 'Enter a valid amount paid with up to 2 decimals.'
      using errcode = '22023';
  end if;

  select *
  into v_appointment
  from public.appointments as existing_appointment
  where existing_appointment.id = p_appointment_id
    and existing_appointment.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Appointment not found.' using errcode = 'P0002';
  end if;

  if p_amount_paid > v_appointment.price then
    raise exception 'Amount paid cannot exceed the appointment price.'
      using errcode = '22023';
  end if;

  if p_status is distinct from v_appointment.status then
    if not (
      (v_appointment.status = 'pending' and p_status in ('confirmed', 'completed', 'cancelled', 'no_show'))
      or (v_appointment.status = 'confirmed' and p_status in ('completed', 'cancelled', 'no_show'))
    ) then
      raise exception 'That appointment status transition is not allowed.'
        using errcode = '22023';
    end if;
  end if;

  if v_appointment.price = 0 or p_amount_paid = v_appointment.price then
    v_payment_status := 'paid';
  elsif p_amount_paid = 0 then
    v_payment_status := 'unpaid';
  else
    v_payment_status := 'partially_paid';
  end if;

  update public.appointments
  set
    status = p_status,
    amount_paid = p_amount_paid,
    payment_status = v_payment_status
  where id = p_appointment_id
    and business_id = p_business_id
  returning * into v_appointment;

  return v_appointment;
end;
$$;

create or replace function public.get_service_dashboard_overview(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month_start date := date_trunc('month', current_date)::date;
  v_today date := current_date;
  v_result jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'totalServices', (
      select count(*)::integer
      from public.services as service
      where service.business_id = p_business_id
    ),
    'activeServices', (
      select count(*)::integer
      from public.services as service
      where service.business_id = p_business_id
        and service.is_active
    ),
    'totalAppointments', (
      select count(*)::integer
      from public.appointments as appointment
      where appointment.business_id = p_business_id
    ),
    'upcomingAppointments', (
      select count(*)::integer
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status in ('pending', 'confirmed')
        and appointment.scheduled_date >= v_today
    ),
    'pendingAppointments', (
      select count(*)::integer
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status = 'pending'
    ),
    'completedAppointments', (
      select count(*)::integer
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status = 'completed'
    ),
    'cancelledAppointments', (
      select count(*)::integer
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status in ('cancelled', 'no_show')
    ),
    'totalServiceRevenue', (
      select coalesce(sum(appointment.price), 0)
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status = 'completed'
    ),
    'totalCollectedRevenue', (
      select coalesce(sum(appointment.amount_paid), 0)
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status not in ('cancelled', 'no_show')
    ),
    'currentMonthRevenue', (
      select coalesce(sum(appointment.price), 0)
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status = 'completed'
        and appointment.scheduled_date >= v_month_start
        and appointment.scheduled_date <= v_today
    ),
    'currentMonthCollectedRevenue', (
      select coalesce(sum(appointment.amount_paid), 0)
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status not in ('cancelled', 'no_show')
        and appointment.scheduled_date >= v_month_start
        and appointment.scheduled_date <= v_today
    ),
    'currentMonthAppointments', (
      select count(*)::integer
      from public.appointments as appointment
      where appointment.business_id = p_business_id
        and appointment.status not in ('cancelled', 'no_show')
        and appointment.scheduled_date >= v_month_start
        and appointment.scheduled_date <= v_today
    ),
    'revenueTrend', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'month', to_char(monthly.month_start, 'YYYY-MM'),
            'revenue', monthly.revenue,
            'orderCount', monthly.appointment_count
          )
          order by monthly.month_start
        )
        from (
          select
            generated.month_start::date as month_start,
            coalesce(sum(appointment.price), 0) as revenue,
            count(appointment.id)::integer as appointment_count
          from generate_series(
            v_month_start::timestamp - interval '5 months',
            v_month_start::timestamp,
            interval '1 month'
          ) as generated(month_start)
          left join public.appointments as appointment
            on appointment.business_id = p_business_id
            and appointment.status = 'completed'
            and appointment.scheduled_date >= generated.month_start::date
            and appointment.scheduled_date <
              (generated.month_start + interval '1 month')::date
            and appointment.scheduled_date <= v_today
          group by generated.month_start
        ) as monthly
      ),
      '[]'::jsonb
    ),
    'upcomingSchedule', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', upcoming.id,
            'appointmentNumber', upcoming.appointment_number,
            'customerName', upcoming.customer_name,
            'serviceName', upcoming.service_name,
            'durationMinutes', upcoming.duration_minutes,
            'price', upcoming.price,
            'scheduledDate', upcoming.scheduled_date,
            'startTime', to_char(upcoming.start_time, 'HH24:MI'),
            'status', upcoming.status::text,
            'staffName', upcoming.staff_name
          )
          order by upcoming.scheduled_date asc, upcoming.start_time asc
        )
        from (
          select
            appointment.id,
            appointment.appointment_number,
            appointment.customer_name,
            appointment.service_name,
            appointment.duration_minutes,
            appointment.price,
            appointment.scheduled_date,
            appointment.start_time,
            appointment.status,
            profile.full_name as staff_name
          from public.appointments as appointment
          left join public.profiles as profile
            on profile.id = appointment.assigned_to
          where appointment.business_id = p_business_id
            and appointment.status in ('pending', 'confirmed')
            and appointment.scheduled_date >= v_today
          order by appointment.scheduled_date asc, appointment.start_time asc
          limit 6
        ) as upcoming
      ),
      '[]'::jsonb
    ),
    'topServices', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'name', ranked.service_name,
            'bookingCount', ranked.booking_count,
            'revenue', ranked.revenue
          )
          order by ranked.booking_count desc, ranked.revenue desc, ranked.service_name
        )
        from (
          select
            appointment.service_name,
            count(*)::integer as booking_count,
            coalesce(sum(appointment.price) filter (where appointment.status = 'completed'), 0) as revenue
          from public.appointments as appointment
          where appointment.business_id = p_business_id
            and appointment.status not in ('cancelled', 'no_show')
          group by appointment.service_name
          order by booking_count desc, revenue desc, appointment.service_name
          limit 5
        ) as ranked
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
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

  delete from public.appointments
  where business_id = p_business_id;

  delete from public.services
  where business_id = p_business_id;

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

revoke all on function public.save_appointment(uuid, uuid, uuid, uuid, uuid, date, time, numeric, text)
  from public, anon, authenticated;
revoke all on function public.update_appointment_status(uuid, uuid, public.appointment_status, numeric)
  from public, anon, authenticated;
revoke all on function public.get_service_dashboard_overview(uuid)
  from public, anon, authenticated;

grant execute on function public.save_appointment(uuid, uuid, uuid, uuid, uuid, date, time, numeric, text)
  to authenticated;
grant execute on function public.update_appointment_status(uuid, uuid, public.appointment_status, numeric)
  to authenticated;
grant execute on function public.get_service_dashboard_overview(uuid)
  to authenticated;

insert into public.module_catalog (
  module_key,
  is_core,
  required_module_keys
)
values
  ('services', false, '{}'),
  ('appointments', false, array['customers', 'services'])
on conflict (module_key) do nothing;

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('services', 'services', true, true),
  ('services', 'appointments', true, true),
  ('services', 'command-center', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

update public.industry_templates
set description =
  'For salons, repair shops, coaching centers, maintenance teams, and other service providers. Includes service catalog, appointment scheduling, customer management, and AI Command Center.'
where industry_key = 'services';

insert into public.business_modules (business_id, module_key)
select business.id, template_module.module_key
from public.businesses as business
join public.industry_template_modules as template_module
  on template_module.industry_key = business.industry_key
  and template_module.is_available
  and template_module.enabled_by_default
where business.industry_key = 'services'
on conflict (business_id, module_key) do nothing;

create or replace function public.get_service_assistant_context(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := current_date;
  v_month_start date := date_trunc('month', current_date)::date;
  v_service_overview jsonb;
  v_recent_appointments jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this business.'
      using errcode = '42501';
  end if;

  v_service_overview := public.get_service_dashboard_overview(p_business_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'appointmentNumber', recent.appointment_number,
        'customer', recent.customer_name,
        'service', recent.service_name,
        'scheduledDate', recent.scheduled_date,
        'startTime', to_char(recent.start_time, 'HH24:MI'),
        'status', recent.status::text,
        'paymentStatus', recent.payment_status::text,
        'price', recent.price,
        'amountPaid', recent.amount_paid,
        'staffName', recent.staff_name
      )
      order by recent.scheduled_date desc, recent.start_time desc
    ),
    '[]'::jsonb
  )
  into v_recent_appointments
  from (
    select
      appointment.appointment_number,
      appointment.customer_name,
      appointment.service_name,
      appointment.scheduled_date,
      appointment.start_time,
      appointment.status,
      appointment.payment_status,
      appointment.price,
      appointment.amount_paid,
      profile.full_name as staff_name
    from public.appointments as appointment
    left join public.profiles as profile
      on profile.id = appointment.assigned_to
    where appointment.business_id = p_business_id
    order by appointment.scheduled_date desc, appointment.start_time desc
    limit 12
  ) as recent;

  return jsonb_build_object(
    'asOfDate', v_today,
    'monthStart', v_month_start,
    'serviceOverview', v_service_overview,
    'recentAppointments', v_recent_appointments
  );
end;
$$;

revoke all on function public.get_service_assistant_context(uuid)
  from public, anon, authenticated;
grant execute on function public.get_service_assistant_context(uuid)
  to authenticated;
