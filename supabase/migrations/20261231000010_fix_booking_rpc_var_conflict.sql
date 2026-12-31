-- ============================================================================
-- Migration 0010: Fix PL/pgSQL OUT-column qualification in booking engine RPCs
-- Adds explicit table aliases and `#variable_conflict use_column` to eliminate
-- any ambiguity between RETURNS TABLE column names and queried table columns.
-- ============================================================================

create or replace function public.engine_create_booking_request(
  p_customer_id uuid,
  p_turf_id uuid,
  p_session_date date,
  p_slot_start timestamptz,
  p_slot_end timestamptz,
  p_idempotency_key text,
  p_customer_notes text default null
)
returns table (
  booking_id uuid,
  booking_reference text,
  status public.booking_status,
  price_snapshot_bdt numeric(12,2),
  owner_response_deadline_at timestamptz,
  was_idempotent_replay boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_existing record;
  v_customer record;
  v_turf record;
  v_deadline_minutes integer := 15;
  v_price numeric(12,2);
  v_dhaka_start time;
  v_dhaka_end time;
  v_dhaka_dow smallint;
  v_reference text;
  v_new_id uuid;
  v_deadline timestamptz;
  v_setting_val jsonb;
begin
  perform public.engine_expire_overdue_bookings();

  if p_idempotency_key is not null and length(trim(p_idempotency_key)) >= 8 then
    select b.id, b.booking_reference, b.status, b.price_snapshot_bdt, b.owner_response_deadline_at, b.customer_id
      into v_existing
    from public.bookings b
    where b.idempotency_key = p_idempotency_key;

    if v_existing.id is not null then
      if v_existing.customer_id <> p_customer_id then
        raise exception 'Idempotency key belongs to another account'
          using errcode = '42501';
      end if;
      return query select
        v_existing.id,
        v_existing.booking_reference,
        v_existing.status,
        v_existing.price_snapshot_bdt,
        v_existing.owner_response_deadline_at,
        true;
      return;
    end if;
  end if;

  if p_slot_end <= p_slot_start then
    raise exception 'Slot end time must be after slot start time'
      using errcode = '22023';
  end if;

  if p_slot_start <= now() then
    raise exception 'Cannot request a booking slot in the past'
      using errcode = '22023';
  end if;

  select u.id, u.status, u.full_name into v_customer
  from public.users u
  where u.id = p_customer_id;

  if v_customer.id is null or v_customer.status <> 'active' then
    raise exception 'Customer account is not active'
      using errcode = '42501';
  end if;

  select t.id, t.owner_id, t.name, t.base_price_bdt, t.approval_status, t.is_active
    into v_turf
  from public.turfs t
  where t.id = p_turf_id
  for share;

  if v_turf.id is null or v_turf.approval_status <> 'approved' or not v_turf.is_active then
    raise exception 'This turf is not currently available for booking'
      using errcode = '22023';
  end if;

  if v_turf.owner_id = p_customer_id then
    raise exception 'Turf owners cannot book their own turf as a customer'
      using errcode = '22023';
  end if;

  v_dhaka_start := (p_slot_start at time zone 'Asia/Dhaka')::time;
  v_dhaka_end := (p_slot_end at time zone 'Asia/Dhaka')::time;
  v_dhaka_dow := extract(dow from (p_slot_start at time zone 'Asia/Dhaka'))::smallint;

  if exists (
    select 1
    from public.turf_operating_hours h
    where h.turf_id = p_turf_id
      and h.day_of_week = v_dhaka_dow
      and (h.is_closed = true or v_dhaka_start < h.open_time or v_dhaka_end > h.close_time)
  ) then
    raise exception 'Selected slot is outside the turf operating hours'
      using errcode = '22023';
  end if;

  select ts.price_bdt into v_price
  from public.turf_slots ts
  where ts.turf_id = p_turf_id
    and ts.is_active = true
    and (ts.day_of_week is null or ts.day_of_week = v_dhaka_dow)
    and v_dhaka_start >= ts.start_time
    and v_dhaka_end <= ts.end_time
  order by (ts.day_of_week is not null) desc, ts.created_at desc
  limit 1;

  v_price := coalesce(v_price, v_turf.base_price_bdt);

  select ps.value into v_setting_val
  from public.platform_settings ps
  where ps.key = 'owner_response_deadline_minutes';

  if v_setting_val is not null then
    begin
      v_deadline_minutes := greatest(1, least(1440, (v_setting_val #>> '{}')::integer));
    exception when others then
      v_deadline_minutes := 15;
    end;
  end if;

  v_deadline := now() + make_interval(mins => v_deadline_minutes);
  v_reference := format(
    'TRF-%s-%s',
    to_char(now() at time zone 'Asia/Dhaka', 'YYYYMMDD'),
    upper(encode(extensions.gen_random_bytes(3), 'hex'))
  );

  insert into public.bookings (
    booking_reference,
    idempotency_key,
    turf_id,
    owner_id,
    customer_id,
    session_date,
    slot_start,
    slot_end,
    status,
    payment_status,
    price_snapshot_bdt,
    owner_response_deadline_at,
    customer_notes
  ) values (
    v_reference,
    nullif(trim(p_idempotency_key), ''),
    p_turf_id,
    v_turf.owner_id,
    p_customer_id,
    p_session_date,
    p_slot_start,
    p_slot_end,
    'pending_owner_approval',
    'not_submitted',
    v_price,
    v_deadline,
    nullif(trim(coalesce(p_customer_notes, '')), '')
  )
  returning id into v_new_id;

  insert into public.booking_status_history (
    booking_id, from_status, to_status, changed_by, reason, metadata
  ) values (
    v_new_id,
    null,
    'pending_owner_approval',
    p_customer_id,
    'Booking request submitted by customer',
    jsonb_build_object('price_snapshot_bdt', v_price, 'owner_response_deadline_minutes', v_deadline_minutes)
  );

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values
    (
      p_customer_id,
      'booking.requested',
      'in_app',
      'Booking Request Submitted',
      format('Your request %s for %s (৳%s) is awaiting owner approval.', v_reference, v_turf.name, v_price),
      '/account/bookings',
      'sent'
    ),
    (
      v_turf.owner_id,
      'booking.received',
      'in_app',
      'New Booking Request Received',
      format('New request %s for %s on %s (৳%s). Respond within %s minutes.', v_reference, v_turf.name, p_session_date, v_price, v_deadline_minutes),
      '/owner/bookings',
      'sent'
    );

  return query select v_new_id, v_reference, 'pending_owner_approval'::public.booking_status, v_price, v_deadline, false;
end;
$$;

revoke all on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) to service_role;
