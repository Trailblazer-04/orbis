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
  v_conflict record;
  v_req_start timestamp;
  v_req_end timestamp;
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

    perform pg_advisory_xact_lock(
      hashtext(p_business_id::text || ':' || p_assigned_to::text)
    );

    v_req_start := p_scheduled_date + p_start_time;
    v_req_end := v_req_start + make_interval(mins => v_service.duration_minutes);

    select
      existing_appointment.appointment_number,
      existing_appointment.scheduled_date,
      to_char(existing_appointment.start_time, 'HH24:MI') as start_time_text,
      existing_appointment.duration_minutes
    into v_conflict
    from public.appointments as existing_appointment
    where existing_appointment.business_id = p_business_id
      and existing_appointment.assigned_to = p_assigned_to
      and existing_appointment.status in ('pending', 'confirmed')
      and (p_appointment_id is null or existing_appointment.id <> p_appointment_id)
      and existing_appointment.scheduled_date between (p_scheduled_date - 1) and (p_scheduled_date + 1)
      and v_req_start < (
        existing_appointment.scheduled_date
        + existing_appointment.start_time
        + make_interval(mins => existing_appointment.duration_minutes)
      )
      and v_req_end > (
        existing_appointment.scheduled_date
        + existing_appointment.start_time
      )
    order by existing_appointment.scheduled_date asc, existing_appointment.start_time asc
    limit 1;

    if found then
      raise exception 'This team member already has an overlapping appointment (% on % at % for % min). Choose another time or employee.',
        v_conflict.appointment_number,
        v_conflict.scheduled_date,
        v_conflict.start_time_text,
        v_conflict.duration_minutes
        using errcode = '23P01';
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

alter table public.business_insights
  drop constraint if exists business_insights_kind_check,
  add constraint business_insights_kind_check check (
    kind in (
      'low_stock',
      'sales_decline',
      'sales_growth',
      'best_seller',
      'inactive_customers',
      'high_cancellation_rate',
      'top_service',
      'low_demand_service',
      'booking_trend_decline',
      'booking_trend_growth',
      'staff_workload'
    )
  );

alter table public.business_insights
  drop constraint if exists business_insights_action_type_check,
  add constraint business_insights_action_type_check check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers',
      'review_appointments',
      'review_services',
      'review_team'
    )
  );

alter table public.business_insight_actions
  drop constraint if exists business_insight_actions_action_type_check,
  add constraint business_insight_actions_action_type_check check (
    action_type in (
      'receive_stock',
      'review_inventory',
      'review_orders',
      'review_products',
      'review_customers',
      'review_appointments',
      'review_services',
      'review_team'
    )
  );

update public.module_catalog
set required_module_keys = array['customers']
where module_key = 'insights';

insert into public.industry_template_modules (
  industry_key,
  module_key,
  is_available,
  enabled_by_default
)
values
  ('services', 'insights', true, true)
on conflict (industry_key, module_key)
do update set
  is_available = excluded.is_available,
  enabled_by_default = excluded.enabled_by_default;

insert into public.business_modules (business_id, module_key)
select business.id, 'insights'
from public.businesses as business
where business.industry_key = 'services'
on conflict (business_id, module_key) do nothing;

create or replace function public.generate_business_insight_report(
  p_business_id uuid,
  p_scheduled_for date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_id uuid;
  v_current_month date := date_trunc('month', current_date)::date;
  v_is_service_business boolean := false;
  v_previous_revenue numeric(14, 2) := 0;
  v_recent_revenue numeric(14, 2) := 0;
  v_previous_collected numeric(14, 2) := 0;
  v_recent_collected numeric(14, 2) := 0;
  v_previous_bookings integer := 0;
  v_recent_bookings integer := 0;
  v_change_percent numeric(8, 2);
  v_inactive_customer_count integer := 0;
  v_total_recent_appts integer := 0;
  v_cancelled_recent_appts integer := 0;
  v_cancel_rate numeric(6, 2) := 0;
  v_top_service record;
  v_least_service record;
  v_active_service_count integer := 0;
  v_top_staff record;
  v_unassigned_upcoming integer := 0;
  v_best_seller record;
  v_product record;
  v_receipt_quantity bigint;
  v_result jsonb;
begin
  if coalesce((select auth.role()), '') = 'service_role' then
    if p_scheduled_for is null
      or p_scheduled_for <> (now() at time zone 'UTC')::date
    then
      raise exception 'Scheduled reports must use the current UTC date.'
        using errcode = '22023';
    end if;
  elsif p_scheduled_for is not null
    or not public.is_business_admin(p_business_id)
  then
    raise exception 'Only business owners and admins can generate insights.'
      using errcode = '42501';
  end if;

  select (
    exists (
      select 1
      from public.business_modules as bm
      where bm.business_id = p_business_id
        and bm.module_key in ('services', 'appointments')
    )
    and not exists (
      select 1
      from public.business_modules as bm
      where bm.business_id = p_business_id
        and bm.module_key = 'orders'
    )
  )
  into v_is_service_business;

  insert into public.business_insight_reports (
    business_id,
    created_by,
    scheduled_for
  )
  values (
    p_business_id,
    (select auth.uid()),
    p_scheduled_for
  )
  returning id into v_report_id;

  if v_is_service_business then
    select
      coalesce(sum(appointment.price) filter (
        where appointment.status = 'completed'
          and appointment.scheduled_date >= current_date - 59
          and appointment.scheduled_date < current_date - 29
      ), 0),
      coalesce(sum(appointment.price) filter (
        where appointment.status = 'completed'
          and appointment.scheduled_date >= current_date - 29
          and appointment.scheduled_date <= current_date
      ), 0),
      count(*) filter (
        where appointment.status not in ('cancelled', 'no_show')
          and appointment.scheduled_date >= current_date - 59
          and appointment.scheduled_date < current_date - 29
      )::integer,
      count(*) filter (
        where appointment.status not in ('cancelled', 'no_show')
          and appointment.scheduled_date >= current_date - 29
          and appointment.scheduled_date <= current_date
      )::integer
    into
      v_previous_revenue,
      v_recent_revenue,
      v_previous_bookings,
      v_recent_bookings
    from public.appointments as appointment
    where appointment.business_id = p_business_id;

    if v_previous_revenue > 0 and v_recent_revenue <> v_previous_revenue then
      v_change_percent := round(
        ((v_recent_revenue - v_previous_revenue) / v_previous_revenue) * 100,
        2
      );

      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        case when v_recent_revenue < v_previous_revenue
          then 'booking_trend_decline' else 'booking_trend_growth' end,
        case when v_recent_revenue < v_previous_revenue
          then 'high' else 'positive' end,
        case when v_recent_revenue < v_previous_revenue
          then 'Completed service revenue declined over the last 30 days'
          else 'Completed service revenue grew over the last 30 days' end,
        format(
          'Completed service revenue in the last 30 days was %s across %s active bookings, compared with %s across %s active bookings in the preceding 30 days (%s%%).',
          to_char(v_recent_revenue, 'FM999,999,999,990.00'),
          v_recent_bookings,
          to_char(v_previous_revenue, 'FM999,999,999,990.00'),
          v_previous_bookings,
          to_char(abs(v_change_percent), 'FM999,990.00')
        ),
        jsonb_build_object(
          'currency', 'USD',
          'previous30DaysRevenue', v_previous_revenue,
          'recent30DaysRevenue', v_recent_revenue,
          'previous30DaysBookings', v_previous_bookings,
          'recent30DaysBookings', v_recent_bookings,
          'changePercent', v_change_percent,
          'asOfDate', current_date
        ),
        case when v_recent_revenue < v_previous_revenue
          then 'Review upcoming and cancelled appointments and follow up with repeat clients to fill open schedule slots.'
          else 'Keep capacity aligned with demand and consider promoting your highest-converting services.' end,
        'review_appointments',
        'Review appointment schedule',
        jsonb_build_object('href', '/dashboard/appointments')
      );
    end if;

    select
      count(*)::integer,
      count(*) filter (where appointment.status in ('cancelled', 'no_show'))::integer
    into v_total_recent_appts, v_cancelled_recent_appts
    from public.appointments as appointment
    where appointment.business_id = p_business_id
      and appointment.scheduled_date >= current_date - 59
      and appointment.scheduled_date <= current_date;

    if v_total_recent_appts >= 3 and v_cancelled_recent_appts > 0 then
      v_cancel_rate := round(
        (v_cancelled_recent_appts::numeric / v_total_recent_appts) * 100,
        1
      );
      if v_cancel_rate >= 20 then
        insert into public.business_insights (
          business_id, report_id, kind, priority, title, finding, evidence,
          recommendation, action_type, action_title, action_payload
        )
        values (
          p_business_id,
          v_report_id,
          'high_cancellation_rate',
          'high',
          'High appointment cancellation and no-show rate',
          format(
            '%s of %s appointments in the last 60 days (%s%%) were cancelled or marked as no-show.',
            v_cancelled_recent_appts,
            v_total_recent_appts,
            to_char(v_cancel_rate, 'FM990.0')
          ),
          jsonb_build_object(
            'cancelledOrNoShowCount', v_cancelled_recent_appts,
            'totalAppointments60Days', v_total_recent_appts,
            'ratePercent', v_cancel_rate,
            'asOfDate', current_date
          ),
          'Confirm pending appointments ahead of time and consider collecting partial deposits on high-demand slots.',
          'review_appointments',
          'Review cancelled & pending bookings',
          jsonb_build_object('href', '/dashboard/appointments')
        );
      end if;
    end if;

    select
      appointment.service_id,
      appointment.service_name,
      count(*)::integer as booking_count,
      coalesce(sum(appointment.price) filter (where appointment.status = 'completed'), 0) as completed_revenue
    into v_top_service
    from public.appointments as appointment
    where appointment.business_id = p_business_id
      and appointment.status not in ('cancelled', 'no_show')
      and appointment.scheduled_date >= current_date - 89
    group by appointment.service_id, appointment.service_name
    order by count(*) desc, completed_revenue desc, appointment.service_name
    limit 1;

    if found then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'top_service',
        'positive',
        format('%s is your most booked service', v_top_service.service_name),
        format(
          '%s received %s bookings and generated %s in completed revenue over the last 90 days.',
          v_top_service.service_name,
          v_top_service.booking_count,
          to_char(v_top_service.completed_revenue, 'FM999,999,999,990.00')
        ),
        jsonb_build_object(
          'serviceId', v_top_service.service_id,
          'serviceName', v_top_service.service_name,
          'bookingCount', v_top_service.booking_count,
          'completedRevenue', v_top_service.completed_revenue,
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Ensure enough staff availability is allocated for this service during peak booking windows.',
        'review_services',
        'Review service catalog',
        jsonb_build_object('href', '/dashboard/services')
      );
    end if;

    select count(*)::integer
    into v_active_service_count
    from public.services as service
    where service.business_id = p_business_id
      and service.is_active;

    if v_active_service_count >= 2 then
      select
        service.id,
        service.name,
        count(appointment.id)::integer as booking_count
      into v_least_service
      from public.services as service
      left join public.appointments as appointment
        on appointment.business_id = service.business_id
        and appointment.service_id = service.id
        and appointment.status not in ('cancelled', 'no_show')
        and appointment.scheduled_date >= current_date - 89
      where service.business_id = p_business_id
        and service.is_active
      group by service.id, service.name
      order by count(appointment.id) asc, service.name asc
      limit 1;

      if found and (v_top_service.service_id is null or v_least_service.id <> v_top_service.service_id)
        and v_least_service.booking_count <= 1
      then
        insert into public.business_insights (
          business_id, report_id, kind, priority, title, finding, evidence,
          recommendation, action_type, action_title, action_payload
        )
        values (
          p_business_id,
          v_report_id,
          'low_demand_service',
          'medium',
          format('%s has low booking demand', v_least_service.name),
          format(
            '%s recorded %s active bookings over the last 90 days.',
            v_least_service.name,
            v_least_service.booking_count
          ),
          jsonb_build_object(
            'serviceId', v_least_service.id,
            'serviceName', v_least_service.name,
            'bookingCount', v_least_service.booking_count,
            'lookbackDays', 90,
            'asOfDate', current_date
          ),
          'Review pricing, duration, or visibility for this service, or bundle it with your most popular offering.',
          'review_services',
          'Review underbooked service',
          jsonb_build_object('href', '/dashboard/services')
        );
      end if;
    end if;

    select count(*)::integer
    into v_inactive_customer_count
    from public.customers as customer
    where customer.business_id = p_business_id
      and exists (
        select 1
        from public.appointments as appointment
        where appointment.business_id = p_business_id
          and appointment.customer_id = customer.id
          and appointment.status not in ('cancelled', 'no_show')
      )
      and not exists (
        select 1
        from public.appointments as appointment
        where appointment.business_id = p_business_id
          and appointment.customer_id = customer.id
          and appointment.status not in ('cancelled', 'no_show')
          and appointment.scheduled_date >= current_date - 89
      );

    if v_inactive_customer_count > 0 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'inactive_customers',
        'medium',
        'Past clients have not rebooked recently',
        format(
          '%s customers with previous appointments have not booked in the last 90 days.',
          v_inactive_customer_count
        ),
        jsonb_build_object(
          'inactiveCustomerCount', v_inactive_customer_count,
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Review your customer list and send a follow-up reminder or seasonal booking offer to returning clients.',
        'review_customers',
        'Review customer list',
        jsonb_build_object('href', '/dashboard/customers')
      );
    end if;

    select count(*)::integer
    into v_unassigned_upcoming
    from public.appointments as appointment
    where appointment.business_id = p_business_id
      and appointment.status in ('pending', 'confirmed')
      and appointment.scheduled_date >= current_date
      and appointment.assigned_to is null;

    select
      coalesce(profile.full_name, 'Team member') as staff_name,
      count(appointment.id)::integer as appointment_count
    into v_top_staff
    from public.appointments as appointment
    join public.profiles as profile
      on profile.id = appointment.assigned_to
    where appointment.business_id = p_business_id
      and appointment.status not in ('cancelled', 'no_show')
      and appointment.scheduled_date >= current_date - 29
    group by profile.id, profile.full_name
    order by count(appointment.id) desc, profile.full_name asc
    limit 1;

    if v_unassigned_upcoming > 0 or found then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'staff_workload',
        case when v_unassigned_upcoming > 0 then 'medium' else 'positive' end,
        case when v_unassigned_upcoming > 0
          then 'Upcoming appointments need staff assignment'
          else 'Team appointment workload summary' end,
        case when v_unassigned_upcoming > 0
          then format(
            '%s upcoming appointments are currently unassigned.%s',
            v_unassigned_upcoming,
            case when v_top_staff.staff_name is not null
              then format(' %s leads recent bookings with %s appointments in the last 30 days.', v_top_staff.staff_name, v_top_staff.appointment_count)
              else '' end
          )
          else format(
            '%s handled the highest volume with %s active appointments over the last 30 days.',
            v_top_staff.staff_name,
            v_top_staff.appointment_count
          ) end,
        jsonb_build_object(
          'unassignedUpcomingCount', v_unassigned_upcoming,
          'topStaffName', v_top_staff.staff_name,
          'topStaffBookings30Days', coalesce(v_top_staff.appointment_count, 0),
          'asOfDate', current_date
        ),
        case when v_unassigned_upcoming > 0
          then 'Assign upcoming appointments to available team members to prevent scheduling gaps.'
          else 'Monitor staff workload distribution and balance bookings across your team.' end,
        case when v_unassigned_upcoming > 0 then 'review_appointments' else 'review_team' end,
        case when v_unassigned_upcoming > 0 then 'Assign upcoming bookings' else 'Review team workload' end,
        jsonb_build_object('href', case when v_unassigned_upcoming > 0 then '/dashboard/appointments' else '/dashboard/team' end)
      );
    end if;
  else
    select
      coalesce(
        sum(order_record.total_amount) filter (
          where order_record.order_date >= v_current_month - interval '6 months'
            and order_record.order_date < v_current_month - interval '3 months'
        ),
        0
      ),
      coalesce(
        sum(order_record.total_amount) filter (
          where order_record.order_date >= v_current_month - interval '3 months'
            and order_record.order_date < v_current_month
        ),
        0
      ),
      coalesce(
        sum(order_record.amount_paid) filter (
          where order_record.order_date >= v_current_month - interval '6 months'
            and order_record.order_date < v_current_month - interval '3 months'
        ),
        0
      ),
      coalesce(
        sum(order_record.amount_paid) filter (
          where order_record.order_date >= v_current_month - interval '3 months'
            and order_record.order_date < v_current_month
        ),
        0
      )
    into
      v_previous_revenue,
      v_recent_revenue,
      v_previous_collected,
      v_recent_collected
    from public.orders as order_record
    where order_record.business_id = p_business_id
      and order_record.status <> 'cancelled';

    if v_previous_revenue > 0 and v_recent_revenue <> v_previous_revenue then
      v_change_percent := round(
        ((v_recent_revenue - v_previous_revenue) / v_previous_revenue) * 100,
        2
      );

      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        case when v_recent_revenue < v_previous_revenue
          then 'sales_decline' else 'sales_growth' end,
        case when v_recent_revenue < v_previous_revenue
          then 'high' else 'positive' end,
        case when v_recent_revenue < v_previous_revenue
          then 'Non-cancelled order value declined across the latest completed months'
          else 'Non-cancelled order value increased across the latest completed months' end,
        format(
          'Non-cancelled order totals in the latest three completed months were %s compared with %s in the preceding three completed months (%s%%). Collected payments in those periods were %s and %s respectively.',
          to_char(v_recent_revenue, 'FM999,999,999,990.00'),
          to_char(v_previous_revenue, 'FM999,999,999,990.00'),
          to_char(abs(v_change_percent), 'FM999,990.00'),
          to_char(v_recent_collected, 'FM999,999,999,990.00'),
          to_char(v_previous_collected, 'FM999,999,999,990.00')
        ),
        jsonb_build_object(
          'currency', 'USD',
          'comparison', 'non-cancelled order totals across latest three completed months vs preceding three',
          'previousPeriodRevenue', v_previous_revenue,
          'recentPeriodRevenue', v_recent_revenue,
          'previousPeriodCollectedPayments', v_previous_collected,
          'recentPeriodCollectedPayments', v_recent_collected,
          'changePercent', v_change_percent,
          'previousPeriodStart', v_current_month - interval '6 months',
          'recentPeriodStart', v_current_month - interval '3 months',
          'asOfDate', current_date
        ),
        case when v_recent_revenue < v_previous_revenue
          then 'Review recent orders and compare the affected months with your earlier sales activity before changing pricing or promotions.'
          else 'Review which orders contributed to the increase and keep an eye on the trend over the next completed month.' end,
        'review_orders',
        'Review order history',
        jsonb_build_object('href', '/dashboard/orders')
      );
    end if;

    select count(*)::integer
    into v_inactive_customer_count
    from public.customers as customer
    where customer.business_id = p_business_id
      and customer.total_orders > 0
      and not exists (
        select 1
        from public.orders as order_record
        where order_record.business_id = p_business_id
          and order_record.customer_id = customer.id
          and order_record.status <> 'cancelled'
          and order_record.order_date >= current_date - 89
          and order_record.order_date <= current_date
      );

    if v_inactive_customer_count > 0 then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'inactive_customers',
        'medium',
        'Previously purchasing customers have gone quiet',
        format(
          '%s customers with at least one non-cancelled order have not placed one in the last 90 days.',
          v_inactive_customer_count
        ),
        jsonb_build_object(
          'inactiveCustomerCount', v_inactive_customer_count,
          'inactiveDefinition', 'at least one non-cancelled order historically and none in the last 90 days',
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Review the customer list and consider a relevant follow-up for customers who have not ordered recently.',
        'review_customers',
        'Review customer list',
        jsonb_build_object('href', '/dashboard/customers')
      );
    end if;

    select
      item.product_id,
      item.product_name,
      item.product_sku,
      sum(item.quantity)::bigint as units_sold,
      coalesce(sum(item.line_total), 0)::numeric(14, 2) as sales_amount
    into v_best_seller
    from public.order_items as item
    join public.orders as order_record
      on order_record.id = item.order_id
      and order_record.business_id = item.business_id
    where item.business_id = p_business_id
      and order_record.status <> 'cancelled'
      and order_record.order_date >= current_date - 89
      and order_record.order_date <= current_date
    group by item.product_id, item.product_name, item.product_sku
    order by sum(item.quantity) desc, sum(item.line_total) desc, item.product_name
    limit 1;

    if found then
      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'best_seller',
        'positive',
        format('%s is the leading product by units sold', v_best_seller.product_name),
        format(
          '%s sold %s units and recorded %s in line sales over the last 90 days.',
          v_best_seller.product_name,
          v_best_seller.units_sold,
          to_char(v_best_seller.sales_amount, 'FM999,999,999,990.00')
        ),
        jsonb_build_object(
          'productId', v_best_seller.product_id,
          'productName', v_best_seller.product_name,
          'sku', v_best_seller.product_sku,
          'unitsSold', v_best_seller.units_sold,
          'lineSales', v_best_seller.sales_amount,
          'lookbackDays', 90,
          'asOfDate', current_date
        ),
        'Check this product''s current stock and recent sales before planning your next replenishment.',
        'review_products',
        'Review best-selling product',
        jsonb_build_object('href', '/dashboard/products')
      );
    end if;

    for v_product in
      select
        product.id,
        product.name,
        product.sku,
        product.category,
        product.available_stock,
        product.low_stock_threshold,
        coalesce(recent_sales.units_sold, 0)::bigint as units_sold_30_days,
        coalesce(movements.stock_received, 0)::bigint as stock_received_30_days,
        coalesce(movements.order_deductions, 0)::bigint as order_deductions_30_days
      from public.products as product
      left join lateral (
        select sum(item.quantity)::bigint as units_sold
        from public.order_items as item
        join public.orders as order_record
          on order_record.id = item.order_id
          and order_record.business_id = item.business_id
        where item.business_id = product.business_id
          and item.product_id = product.id
          and order_record.status <> 'cancelled'
          and order_record.order_date >= current_date - 29
          and order_record.order_date <= current_date
      ) as recent_sales on true
      left join lateral (
        select
          coalesce(
            sum(movement.change_quantity) filter (
              where movement.movement_type = 'stock_received'
            ),
            0
          )::bigint as stock_received,
          coalesce(
            sum(abs(movement.change_quantity)) filter (
              where movement.movement_type = 'order_deduction'
            ),
            0
          )::bigint as order_deductions
        from public.inventory_movements as movement
        where movement.business_id = product.business_id
          and movement.product_id = product.id
          and movement.created_at >= current_date - 29
          and movement.created_at <= now()
      ) as movements on true
      where product.business_id = p_business_id
        and product.is_active
        and product.available_stock <= product.low_stock_threshold
      order by
        (product.available_stock = 0) desc,
        recent_sales.units_sold desc nulls last,
        product.available_stock,
        product.name
      limit 10
    loop
      v_receipt_quantity := greatest(
        v_product.units_sold_30_days - v_product.available_stock,
        0
      );

      insert into public.business_insights (
        business_id, report_id, kind, priority, title, finding, evidence,
        recommendation, action_type, action_title, action_payload
      )
      values (
        p_business_id,
        v_report_id,
        'low_stock',
        case when v_product.available_stock = 0 then 'high' else 'medium' end,
        case when v_product.available_stock = 0
          then format('%s is out of stock', v_product.name)
          else format('%s is running low', v_product.name) end,
        format(
          '%s has %s units available (low-stock threshold: %s). %s non-cancelled units sold in the last 30 days; the inventory ledger records %s units received and %s units deducted for orders in that period.',
          v_product.name,
          v_product.available_stock,
          v_product.low_stock_threshold,
          v_product.units_sold_30_days,
          v_product.stock_received_30_days,
          v_product.order_deductions_30_days
        ),
        jsonb_build_object(
          'productId', v_product.id,
          'productName', v_product.name,
          'sku', v_product.sku,
          'category', v_product.category,
          'availableStock', v_product.available_stock,
          'lowStockThreshold', v_product.low_stock_threshold,
          'unitsSoldLast30Days', v_product.units_sold_30_days,
          'stockReceivedLast30Days', v_product.stock_received_30_days,
          'orderDeductionsLast30Days', v_product.order_deductions_30_days,
          'suggestedReceiptQuantity', v_receipt_quantity,
          'lookbackDays', 30,
          'asOfDate', current_date
        ),
        case when v_receipt_quantity > 0 then
          format(
            'Approve receiving %s units to bring available stock up to the number of units sold in the last 30 days. This is a historical-demand reference, not a supplier purchase order.',
            v_receipt_quantity
          )
        else
          'Review this product in Inventory. No replenishment quantity is suggested because recent 30-day sales do not exceed current stock.'
        end,
        case when v_receipt_quantity > 0
          then 'receive_stock' else 'review_inventory' end,
        case when v_receipt_quantity > 0
          then format('Receive %s units', v_receipt_quantity)
          else 'Review inventory level' end,
        case when v_receipt_quantity > 0 then
          jsonb_build_object(
            'product_id', v_product.id,
            'quantity', v_receipt_quantity,
            'units_sold_30_days', v_product.units_sold_30_days,
            'stock_at_generation', v_product.available_stock
          )
        else
          jsonb_build_object('href', '/dashboard/inventory')
        end
      );
    end loop;
  end if;

  insert into public.business_insight_actions (
    business_id,
    insight_id,
    action_type,
    title,
    reason,
    payload,
    created_by
  )
  select
    insight.business_id,
    insight.id,
    insight.action_type,
    insight.action_title,
    insight.recommendation,
    insight.action_payload,
    (select auth.uid())
  from public.business_insights as insight
  where insight.business_id = p_business_id
    and insight.report_id = v_report_id;

  update public.business_insights as insight
  set priority_rank = ranked.priority_position
  from (
    select
      candidate.id,
      row_number() over (
        order by
          case candidate.priority
            when 'high' then 1
            when 'medium' then 2
            else 3
          end,
          candidate.created_at,
          candidate.id
      )::integer as priority_position
    from public.business_insights as candidate
    where candidate.business_id = p_business_id
      and candidate.report_id = v_report_id
  ) as ranked
  where insight.id = ranked.id;

  update public.business_insight_reports as report
  set
    insight_count = (
      select count(*)::integer
      from public.business_insights as insight
      where insight.business_id = p_business_id
        and insight.report_id = v_report_id
    ),
    priority_order = coalesce(
      (
        select jsonb_agg(insight.id order by insight.priority_rank)
        from public.business_insights as insight
        where insight.business_id = p_business_id
          and insight.report_id = v_report_id
      ),
      '[]'::jsonb
    )
  where report.id = v_report_id;

  select jsonb_build_object(
    'id', report.id,
    'business_id', report.business_id,
    'ai_provider', report.ai_provider,
    'insight_count', report.insight_count,
    'created_at', report.created_at,
    'insights', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', insight.id,
            'kind', insight.kind,
            'priority', insight.priority,
            'priority_rank', insight.priority_rank,
            'title', insight.title,
            'finding', insight.finding,
            'evidence', insight.evidence,
            'recommendation', insight.recommendation,
            'action', jsonb_build_object(
              'id', action.id,
              'action_type', action.action_type,
              'title', action.title,
              'reason', action.reason,
              'payload', action.payload,
              'status', action.status
            )
          )
          order by insight.priority_rank
        )
        from public.business_insights as insight
        join public.business_insight_actions as action
          on action.business_id = insight.business_id
          and action.insight_id = insight.id
        where insight.business_id = report.business_id
          and insight.report_id = report.id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from public.business_insight_reports as report
  where report.id = v_report_id;

  return v_result;
end;
$$;
