-- ============================================================================
-- Migration 0009: Core Transactional Booking Engine RPCs
-- Strictly executable ONLY by `service_role` (revoked from PUBLIC/anon/authenticated)
-- so all mutations pass through verified server-side auth & Zod validation while
-- executing atomically inside PostgreSQL transactions with row locking and
-- database-level double-booking exclusion constraints.
-- ============================================================================

-- 1. Expire overdue pending owner approvals & overdue customer payment windows
create or replace function public.engine_expire_overdue_bookings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_count integer := 0;
  v_reason text;
begin
  for v_row in
    select id, booking_reference, customer_id, owner_id, status
    from public.bookings
    where (
      status = 'pending_owner_approval'
      and owner_response_deadline_at is not null
      and owner_response_deadline_at <= now()
    )
    or (
      status = 'accepted_awaiting_payment'
      and payment_deadline_at is not null
      and payment_deadline_at <= now()
    )
    for update skip locked
  loop
    v_reason := case
      when v_row.status = 'pending_owner_approval'
        then 'Expired automatically: owner response deadline passed'
      else 'Expired automatically: customer payment deadline passed'
    end;

    update public.bookings
    set status = 'expired'
    where id = v_row.id;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason, metadata
    ) values (
      v_row.id, v_row.status, 'expired', null, v_reason,
      jsonb_build_object('automated', true)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values
      (
        v_row.customer_id,
        'booking.expired',
        'in_app',
        'Booking Request Expired',
        format('Booking %s expired (%s). The slot hold has been released.', v_row.booking_reference, v_reason),
        '/account/bookings',
        'sent'
      ),
      (
        v_row.owner_id,
        'booking.expired',
        'in_app',
        'Booking Hold Expired',
        format('Booking %s expired (%s). The slot is open again.', v_row.booking_reference, v_reason),
        '/owner/bookings',
        'sent'
      );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 2. Transactional booking request creation (idempotent, server-priced, double-booking safe)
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
  -- Release any overdue holds before evaluating availability
  perform public.engine_expire_overdue_bookings();

  -- Idempotency check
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

  select id, status, full_name into v_customer
  from public.users
  where id = p_customer_id;

  if v_customer.id is null or v_customer.status <> 'active' then
    raise exception 'Customer account is not active'
      using errcode = '42501';
  end if;

  -- Lock turf row for consistent availability & pricing read
  select id, owner_id, name, base_price_bdt, approval_status, is_active
    into v_turf
  from public.turfs
  where id = p_turf_id
  for share;

  if v_turf.id is null or v_turf.approval_status <> 'approved' or not v_turf.is_active then
    raise exception 'This turf is not currently available for booking'
      using errcode = '22023';
  end if;

  if v_turf.owner_id = p_customer_id then
    raise exception 'Turf owners cannot book their own turf as a customer'
      using errcode = '22023';
  end if;

  -- Verify slot falls inside Dhaka operating hours if custom day row exists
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

  -- Compute authoritative server-side price snapshot (never trust client price)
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

  -- Read configurable owner response deadline from platform_settings
  select value into v_setting_val
  from public.platform_settings
  where key = 'owner_response_deadline_minutes';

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

  -- Insert booking (exclusion constraint `bookings_no_overlapping_active_slots`
  -- and trigger `bookings_validate_integrity` guarantee concurrency safety)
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

-- 3. Owner accept / reject booking request
create or replace function public.engine_owner_respond_booking(
  p_owner_id uuid,
  p_booking_id uuid,
  p_decision text,
  p_reason text default null
)
returns table (
  booking_id uuid,
  booking_reference text,
  status public.booking_status,
  payment_deadline_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
  v_pay_minutes integer := 15;
  v_setting_val jsonb;
  v_pay_deadline timestamptz;
begin
  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status,
         b.owner_response_deadline_at, b.price_snapshot_bdt, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if v_booking.owner_id <> p_owner_id then
    raise exception 'You can only respond to bookings for your own turfs' using errcode = '42501';
  end if;

  if v_booking.status <> 'pending_owner_approval' then
    raise exception 'Booking is no longer awaiting owner approval' using errcode = '22023';
  end if;

  -- Enforce expiration even if scheduled sweep has not run yet
  if v_booking.owner_response_deadline_at is not null and v_booking.owner_response_deadline_at <= now() then
    update public.bookings set status = 'expired' where id = v_booking.id;
    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
    values (v_booking.id, 'pending_owner_approval', 'expired', null, 'Expired before owner response');
    raise exception 'This booking request has already expired' using errcode = '22023';
  end if;

  if p_decision = 'accept' then
    select value into v_setting_val
    from public.platform_settings
    where key = 'customer_payment_deadline_minutes';

    if v_setting_val is not null then
      begin
        v_pay_minutes := greatest(1, least(1440, (v_setting_val #>> '{}')::integer));
      exception when others then
        v_pay_minutes := 15;
      end;
    end if;

    v_pay_deadline := now() + make_interval(mins => v_pay_minutes);

    update public.bookings
    set status = 'accepted_awaiting_payment',
        accepted_at = now(),
        payment_deadline_at = v_pay_deadline
    where id = v_booking.id;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason, metadata)
    values (
      v_booking.id,
      'pending_owner_approval',
      'accepted_awaiting_payment',
      p_owner_id,
      'Accepted by turf owner',
      jsonb_build_object('payment_deadline_minutes', v_pay_minutes)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'booking.accepted',
      'in_app',
      'Booking Accepted — Payment Required',
      format('Your booking %s for %s (৳%s) was accepted. Submit payment within %s minutes.', v_booking.booking_reference, v_booking.turf_name, v_booking.price_snapshot_bdt, v_pay_minutes),
      '/account/bookings',
      'sent'
    );

    return query select v_booking.id, v_booking.booking_reference, 'accepted_awaiting_payment'::public.booking_status, v_pay_deadline;
    return;
  elsif p_decision = 'reject' then
    if p_reason is null or length(trim(p_reason)) < 5 then
      raise exception 'Provide a rejection reason of at least 5 characters' using errcode = '22023';
    end if;

    update public.bookings
    set status = 'rejected',
        rejection_reason = trim(p_reason)
    where id = v_booking.id;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
    values (
      v_booking.id,
      'pending_owner_approval',
      'rejected',
      p_owner_id,
      trim(p_reason)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'booking.rejected',
      'in_app',
      'Booking Request Rejected',
      format('Booking %s for %s was declined: %s', v_booking.booking_reference, v_booking.turf_name, trim(p_reason)),
      '/account/bookings',
      'sent'
    );

    return query select v_booking.id, v_booking.booking_reference, 'rejected'::public.booking_status, null::timestamptz;
    return;
  else
    raise exception 'Invalid owner decision' using errcode = '22023';
  end if;
end;
$$;

-- 4. Customer cancellation / cancellation request workflow
create or replace function public.engine_customer_cancel_booking(
  p_customer_id uuid,
  p_booking_id uuid,
  p_reason text
)
returns table (
  booking_id uuid,
  booking_reference text,
  status public.booking_status,
  cancellation_request_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
  v_req_id uuid := null;
begin
  if p_reason is null or length(trim(p_reason)) < 5 then
    raise exception 'Provide a cancellation reason of at least 5 characters' using errcode = '22023';
  end if;

  select b.id, b.booking_reference, b.customer_id, b.owner_id, b.status, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only cancel your own bookings' using errcode = '42501';
  end if;

  if v_booking.status in ('pending_owner_approval', 'accepted_awaiting_payment') then
    update public.bookings
    set status = 'cancelled',
        cancelled_at = now()
    where id = v_booking.id;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
    values (v_booking.id, v_booking.status, 'cancelled', p_customer_id, trim(p_reason));

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.owner_id,
      'booking.cancelled',
      'in_app',
      'Booking Request Cancelled',
      format('Customer cancelled request %s for %s: %s', v_booking.booking_reference, v_booking.turf_name, trim(p_reason)),
      '/owner/bookings',
      'sent'
    );

    return query select v_booking.id, v_booking.booking_reference, 'cancelled'::public.booking_status, null::uuid;
    return;
  elsif v_booking.status in ('payment_verification_pending', 'confirmed') then
    insert into public.cancellation_requests (booking_id, requested_by, reason, status)
    values (v_booking.id, p_customer_id, trim(p_reason), 'pending')
    returning id into v_req_id;

    update public.bookings
    set status = 'cancellation_requested'
    where id = v_booking.id;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason, metadata)
    values (
      v_booking.id,
      v_booking.status,
      'cancellation_requested',
      p_customer_id,
      trim(p_reason),
      jsonb_build_object('cancellation_request_id', v_req_id)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.owner_id,
      'booking.cancellation_requested',
      'in_app',
      'Cancellation Request Received',
      format('Customer requested cancellation for %s (%s): %s', v_booking.booking_reference, v_booking.turf_name, trim(p_reason)),
      '/owner/bookings',
      'sent'
    );

    return query select v_booking.id, v_booking.booking_reference, 'cancellation_requested'::public.booking_status, v_req_id;
    return;
  else
    raise exception 'Booking cannot be cancelled in status %', v_booking.status using errcode = '22023';
  end if;
end;
$$;

-- 5. Owner / Admin approve or reject cancellation request
create or replace function public.engine_decide_cancellation(
  p_actor_id uuid,
  p_actor_role public.user_role,
  p_cancellation_request_id uuid,
  p_decision text,
  p_notes text default null
)
returns table (
  booking_id uuid,
  booking_status public.booking_status,
  cancellation_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req record;
  v_booking record;
  v_prior_status public.booking_status;
begin
  select cr.id, cr.booking_id, cr.status
    into v_req
  from public.cancellation_requests cr
  where cr.id = p_cancellation_request_id
  for update;

  if v_req.id is null then
    raise exception 'Cancellation request not found' using errcode = 'P0002';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Cancellation request has already been reviewed' using errcode = '22023';
  end if;

  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = v_req.booking_id
  for update of b;

  if p_actor_role <> 'admin' and v_booking.owner_id <> p_actor_id then
    raise exception 'You do not have permission to review this cancellation request' using errcode = '42501';
  end if;

  if p_decision = 'approve' then
    update public.cancellation_requests
    set status = 'approved',
        reviewed_by = p_actor_id,
        reviewed_at = now(),
        review_notes = nullif(trim(coalesce(p_notes, '')), '')
    where id = v_req.id;

    update public.bookings
    set status = 'cancelled',
        cancelled_at = now()
    where id = v_booking.id;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
    values (
      v_booking.id,
      v_booking.status,
      'cancelled',
      p_actor_id,
      coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Cancellation request approved')
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'booking.cancellation_approved',
      'in_app',
      'Cancellation Approved',
      format('Your cancellation request for %s (%s) was approved.', v_booking.booking_reference, v_booking.turf_name),
      '/account/bookings',
      'sent'
    );

    return query select v_booking.id, 'cancelled'::public.booking_status, 'approved'::text;
    return;
  elsif p_decision = 'reject' then
    select h.from_status into v_prior_status
    from public.booking_status_history h
    where h.booking_id = v_booking.id
      and h.to_status = 'cancellation_requested'
    order by h.created_at desc
    limit 1;

    v_prior_status := coalesce(v_prior_status, 'confirmed'::public.booking_status);

    update public.cancellation_requests
    set status = 'rejected',
        reviewed_by = p_actor_id,
        reviewed_at = now(),
        review_notes = nullif(trim(coalesce(p_notes, '')), '')
    where id = v_req.id;

    update public.bookings
    set status = v_prior_status
    where id = v_booking.id;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
    values (
      v_booking.id,
      v_booking.status,
      v_prior_status,
      p_actor_id,
      coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Cancellation request rejected')
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'booking.cancellation_rejected',
      'in_app',
      'Cancellation Request Declined',
      format('Your cancellation request for %s (%s) was declined.', v_booking.booking_reference, v_booking.turf_name),
      '/account/bookings',
      'sent'
    );

    return query select v_booking.id, v_prior_status, 'rejected'::text;
    return;
  else
    raise exception 'Invalid cancellation decision' using errcode = '22023';
  end if;
end;
$$;

-- 6. Mark confirmed booking as completed (unlocks verified review eligibility)
create or replace function public.engine_mark_booking_completed(
  p_actor_id uuid,
  p_actor_role public.user_role,
  p_booking_id uuid
)
returns table (
  booking_id uuid,
  status public.booking_status
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
begin
  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if p_actor_role <> 'admin' and v_booking.owner_id <> p_actor_id then
    raise exception 'Only the assigned owner or an administrator can complete a booking' using errcode = '42501';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be marked completed' using errcode = '22023';
  end if;

  update public.bookings
  set status = 'completed',
      completed_at = now()
  where id = v_booking.id;

  insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
  values (v_booking.id, 'confirmed', 'completed', p_actor_id, 'Session marked completed');

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_booking.customer_id,
    'booking.completed',
    'in_app',
    'Booking Completed',
    format('Your session %s at %s is completed. You can now leave a verified review.', v_booking.booking_reference, v_booking.turf_name),
    '/account/bookings',
    'sent'
  );

  return query select v_booking.id, 'completed'::public.booking_status;
end;
$$;

-- Restrict ALL booking engine RPCs strictly to service_role (zero anon/authenticated exposure)
revoke all on function public.engine_expire_overdue_bookings() from public, anon, authenticated;
revoke all on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.engine_owner_respond_booking(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_customer_cancel_booking(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.engine_decide_cancellation(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_mark_booking_completed(uuid, public.user_role, uuid) from public, anon, authenticated;

grant execute on function public.engine_expire_overdue_bookings() to service_role;
grant execute on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) to service_role;
grant execute on function public.engine_owner_respond_booking(uuid, uuid, text, text) to service_role;
grant execute on function public.engine_customer_cancel_booking(uuid, uuid, text) to service_role;
grant execute on function public.engine_decide_cancellation(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_mark_booking_completed(uuid, public.user_role, uuid) to service_role;
