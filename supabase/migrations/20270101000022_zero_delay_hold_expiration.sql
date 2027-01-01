-- ============================================================================
-- Migration 0022: Zero-Delay Hold Expiration & Scoped Booking Creation Locking
-- Eliminates availability dependence on the */15 scheduled cleanup worker:
--   1. Adds `expires_at` to `public.turf_busy_slots`, kept in sync via trigger
--      and filtered in RLS so expired holds vanish from public availability
--      the exact second their deadline passes (even before cron runs).
--   2. Rewrites `engine_create_booking_request` to lock overlapping bookings
--      for the target turf/slot (`FOR UPDATE`, serialized per turf+date via
--      advisory lock), immediately expire overdue holds inside the same
--      transaction with full history/payment cleanup, and keep the scheduled
--      worker strictly as a backup cleanup sweep.
-- ============================================================================

-- 1. Add expires_at column to turf_busy_slots projection table
alter table public.turf_busy_slots
  add column if not exists expires_at timestamptz;

create index if not exists turf_busy_slots_active_window_idx
  on public.turf_busy_slots (turf_id, starts_at, ends_at, expires_at);

-- Backfill expires_at on existing booked projection rows
update public.turf_busy_slots tbs
set expires_at = case
  when b.status = 'pending_owner_approval' then b.owner_response_deadline_at
  when b.status = 'accepted_awaiting_payment' then b.payment_deadline_at
  when b.status = 'payment_verification_pending' and b.payment_status <> 'cash_pending' then b.slot_start
  else null
end
from public.bookings b
where tbs.source_type = 'booked'
  and tbs.source_id = b.id;

-- 2. Keep expires_at synchronized transactionally on every booking insert/update
create or replace function private.sync_booking_busy_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expires_at timestamptz;
begin
  if tg_op = 'DELETE' then
    delete from public.turf_busy_slots
    where source_type = 'booked' and source_id = old.id;
    return old;
  end if;

  if new.status in (
    'pending_owner_approval',
    'accepted_awaiting_payment',
    'payment_verification_pending',
    'confirmed',
    'cancellation_requested',
    'disputed'
  ) then
    v_expires_at := case
      when new.status = 'pending_owner_approval' then new.owner_response_deadline_at
      when new.status = 'accepted_awaiting_payment' then new.payment_deadline_at
      when new.status = 'payment_verification_pending' and new.payment_status <> 'cash_pending' then new.slot_start
      else null
    end;

    insert into public.turf_busy_slots (turf_id, source_type, source_id, starts_at, ends_at, expires_at)
    values (new.turf_id, 'booked', new.id, new.slot_start, new.slot_end, v_expires_at)
    on conflict (source_type, source_id) do update
      set turf_id = excluded.turf_id,
          starts_at = excluded.starts_at,
          ends_at = excluded.ends_at,
          expires_at = excluded.expires_at;
  else
    delete from public.turf_busy_slots
    where source_type = 'booked' and source_id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_booking_busy_slot() from public, anon, authenticated;

drop trigger if exists bookings_sync_busy_slot on public.bookings;
create trigger bookings_sync_busy_slot
  after insert or update of turf_id, status, payment_status, slot_start, slot_end, owner_response_deadline_at, payment_deadline_at or delete
  on public.bookings
  for each row execute function private.sync_booking_busy_slot();

-- 3. Enforce real-time deadline filtering directly in public RLS policy
--    Overdue holds immediately disappear from public availability without waiting for cron.
drop policy if exists "turf_busy_slots_select_public_approved" on public.turf_busy_slots;
create policy "turf_busy_slots_select_public_approved"
  on public.turf_busy_slots for select
  to anon, authenticated
  using (
    (turf_busy_slots.expires_at is null or turf_busy_slots.expires_at > now())
    and exists (
      select 1
      from public.turfs t
      where t.id = turf_busy_slots.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

-- 4. Upgrade engine_create_booking_request:
--    * Serializes concurrent booking requests per (turf_id, dhaka_date) via advisory xact lock
--    * Locks any overlapping active bookings with `FOR UPDATE` (never skips locked rows)
--    * Immediately expires overdue overlapping holds inside the SAME transaction
--    * Records booking_status_history + payment_verification_history + notifications
--    * Scheduled worker remains a backup cleanup mechanism only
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
  v_overlap record;
  v_pay record;
  v_is_overdue boolean;
  v_expire_reason text;
  v_deadline_minutes integer := 15;
  v_price numeric(12,2);
  v_dhaka_date date;
  v_dhaka_end_date date;
  v_dhaka_start time;
  v_dhaka_end time;
  v_dhaka_dow smallint;
  v_duration_seconds numeric;
  v_reference text;
  v_new_id uuid;
  v_deadline timestamptz;
  v_setting_val jsonb;
begin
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

  v_dhaka_date := (p_slot_start at time zone 'Asia/Dhaka')::date;
  v_dhaka_end_date := (p_slot_end at time zone 'Asia/Dhaka')::date;

  if p_session_date <> v_dhaka_date then
    raise exception 'Session date (%) does not match slot start date in Asia/Dhaka (%)',
      p_session_date, v_dhaka_date
      using errcode = '22023';
  end if;

  if v_dhaka_end_date <> v_dhaka_date then
    raise exception 'Booking slots cannot cross midnight in Asia/Dhaka'
      using errcode = '22023';
  end if;

  select u.id, u.status, u.full_name into v_customer
  from public.users u
  where u.id = p_customer_id;

  if v_customer.id is null or v_customer.status <> 'active' then
    raise exception 'Customer account is not active'
      using errcode = '42501';
  end if;

  -- Serialize concurrent booking attempts & on-demand expirations for this turf + session date
  perform pg_advisory_xact_lock(
    hashtext('booking_slot:' || p_turf_id::text || ':' || v_dhaka_date::text)
  );

  select t.id, t.owner_id, t.name, t.base_price_bdt, t.slot_duration_minutes, t.approval_status, t.is_active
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

  v_duration_seconds := extract(epoch from (p_slot_end - p_slot_start));
  if v_duration_seconds <> (v_turf.slot_duration_minutes * 60) then
    raise exception 'Slot duration must match this turf''s configured % minute slot length',
      v_turf.slot_duration_minutes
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

  -- Lock all overlapping active reservations on this turf/slot (`FOR UPDATE`)
  -- and expire any overdue hold IMMEDIATELY inside this transaction (zero cron delay).
  for v_overlap in
    select b.id, b.booking_reference, b.customer_id, b.owner_id, b.status,
           b.payment_status, b.owner_response_deadline_at, b.payment_deadline_at,
           b.slot_start
    from public.bookings b
    where b.turf_id = p_turf_id
      and b.status in (
        'pending_owner_approval',
        'accepted_awaiting_payment',
        'payment_verification_pending',
        'confirmed',
        'cancellation_requested',
        'disputed'
      )
      and tstzrange(b.slot_start, b.slot_end, '[)') && tstzrange(p_slot_start, p_slot_end, '[)')
    order by b.id asc
    for update
  loop
    v_is_overdue := (
      (v_overlap.status = 'pending_owner_approval'
        and v_overlap.owner_response_deadline_at is not null
        and v_overlap.owner_response_deadline_at <= now())
      or (v_overlap.status = 'accepted_awaiting_payment'
        and v_overlap.payment_deadline_at is not null
        and v_overlap.payment_deadline_at <= now())
      or (v_overlap.status = 'payment_verification_pending'
        and v_overlap.payment_status <> 'cash_pending'
        and v_overlap.slot_start <= now())
    );

    if not v_is_overdue then
      raise exception 'The selected time slot conflicts with an existing active reservation.'
        using errcode = '23P01';
    end if;

    v_expire_reason := case
      when v_overlap.status = 'pending_owner_approval'
        then 'Expired immediately on demand: owner response deadline passed'
      when v_overlap.status = 'accepted_awaiting_payment'
        then 'Expired immediately on demand: customer payment deadline passed'
      else 'Expired immediately on demand: payment remained unverified past session kickoff'
    end;

    update public.bookings
    set status = 'expired'
    where id = v_overlap.id
      and status = v_overlap.status;

    for v_pay in
      select cp.id, cp.status
      from public.customer_payments cp
      where cp.booking_id = v_overlap.id
        and cp.status in ('evidence_submitted', 'verification_pending')
      order by cp.id asc
      for update
    loop
      update public.customer_payments
      set status = 'rejected',
          rejection_reason = 'Booking hold expired before payment verification completed'
      where id = v_pay.id;

      insert into public.payment_verification_history (
        customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
      ) values (
        v_pay.id,
        v_overlap.id,
        'expired_before_verification',
        v_pay.status,
        'rejected',
        null,
        v_expire_reason
      );
    end loop;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason, metadata
    ) values (
      v_overlap.id,
      v_overlap.status,
      'expired',
      null,
      v_expire_reason,
      jsonb_build_object('automated', true, 'expired_on_demand_for_rebook', true)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values
      (
        v_overlap.customer_id,
        'booking.expired',
        'in_app',
        'Booking Request Expired',
        format('Booking %s expired (%s). The slot hold has been released.', v_overlap.booking_reference, v_expire_reason),
        '/account/bookings',
        'sent'
      ),
      (
        v_overlap.owner_id,
        'booking.expired',
        'in_app',
        'Booking Hold Expired',
        format('Booking %s expired (%s). The slot was released for new bookings.', v_overlap.booking_reference, v_expire_reason),
        '/owner/bookings',
        'sent'
      );
  end loop;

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
    v_dhaka_date,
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
      format('New request %s for %s on %s (৳%s). Respond within %s minutes.', v_reference, v_turf.name, v_dhaka_date, v_price, v_deadline_minutes),
      '/owner/bookings',
      'sent'
    );

  return query select v_new_id, v_reference, 'pending_owner_approval'::public.booking_status, v_price, v_deadline, false;
end;
$$;

revoke all on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) to service_role;
