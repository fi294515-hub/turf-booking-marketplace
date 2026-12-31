-- ============================================================================
-- Migration 0016: Deep Audit Hardening Fixes for Phases 6, 7, 8 & 9
-- Fixes:
--   1. Block cross-midnight slot wrap bypassing operating hours in engine_create_booking_request
--   2. Guard engine_decide_cancellation to require booking.status = 'cancellation_requested'
--   3. Prevent duplicate cash_pending submissions in engine_submit_customer_payment
--   4. Harden engine_owner_verify_payment state guards (block overwriting cancellation_requested/
--      disputed/cancelled/expired bookings and prevent double-rejecting payments)
--   5. Fix engine_generate_monthly_commission_statements cross-month settlement attribution so
--      re-generating a prior month never wipes out settlements paid in a later month
--   6. Notify active admins in engine_owner_submit_commission_payment
--   7. Restore pre-dispute booking status in engine_admin_resolve_dispute when resolved/closed
-- ============================================================================

-- 1. Hardened engine_create_booking_request (adds cross-midnight wrap check)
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

  v_dhaka_date := (p_slot_start at time zone 'Asia/Dhaka')::date;
  v_dhaka_end_date := (p_slot_end at time zone 'Asia/Dhaka')::date;

  if p_session_date <> v_dhaka_date then
    raise exception 'Session date (%) does not match slot start date in Asia/Dhaka (%)',
      p_session_date, v_dhaka_date
      using errcode = '22023';
  end if;

  -- Prevent midnight-wrap slots that would bypass single-day operating-hours comparison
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

-- 2. Guard engine_decide_cancellation to require booking.status = 'cancellation_requested'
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
#variable_conflict use_column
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

  if v_booking.status <> 'cancellation_requested' then
    raise exception 'Booking is no longer awaiting cancellation review (current status: %)', v_booking.status
      using errcode = '22023';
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

-- 3. Guard duplicate cash_pending submissions in engine_submit_customer_payment
create or replace function public.engine_submit_customer_payment(
  p_customer_id uuid,
  p_booking_id uuid,
  p_payment_method public.payment_method,
  p_amount_bdt numeric(12,2),
  p_transaction_reference text default null,
  p_paid_at timestamptz default null,
  p_evidence_storage_path text default null
)
returns table (
  payment_id uuid,
  booking_id uuid,
  booking_status public.booking_status,
  payment_status public.payment_status
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_booking record;
  v_cash_enabled boolean := false;
  v_allow_cash_confirm boolean := false;
  v_setting_val jsonb;
  v_confirm_policy jsonb;
  v_new_payment_id uuid;
  v_next_booking_status public.booking_status;
  v_next_payment_status public.payment_status;
  v_tx_ref text;
begin
  select b.id, b.booking_reference, b.customer_id, b.owner_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.payment_deadline_at,
         t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only submit payment for your own booking' using errcode = '42501';
  end if;

  if v_booking.status not in ('accepted_awaiting_payment', 'payment_verification_pending') then
    raise exception 'Payment cannot be submitted while booking is in status %', v_booking.status
      using errcode = '22023';
  end if;

  if v_booking.status = 'accepted_awaiting_payment'
     and v_booking.payment_deadline_at is not null
     and v_booking.payment_deadline_at <= now() then
    raise exception 'Payment deadline for this booking has expired' using errcode = '22023';
  end if;

  if p_amount_bdt < v_booking.price_snapshot_bdt then
    raise exception 'Submitted payment amount (৳%) is less than booking price snapshot (৳%)',
      p_amount_bdt, v_booking.price_snapshot_bdt
      using errcode = '22023';
  end if;

  v_tx_ref := nullif(trim(coalesce(p_transaction_reference, '')), '');

  if p_payment_method = 'cash_at_venue' then
    if v_booking.payment_status = 'cash_pending' then
      raise exception 'A cash-at-venue payment record is already pending for this booking'
        using errcode = '23505';
    end if;

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'cash_at_venue_enabled';

    if v_setting_val is not null then
      v_cash_enabled := (v_setting_val #>> '{}') = 'true';
    end if;

    if not v_cash_enabled then
      raise exception 'Cash at venue payment is currently disabled by platform policy'
        using errcode = '22023';
    end if;

    select ps.value into v_confirm_policy
    from public.platform_settings ps
    where ps.key = 'booking_confirmation_policy';

    if v_confirm_policy is not null and (v_confirm_policy ->> 'allowCashConfirmationWithoutPrepay') = 'true' then
      v_allow_cash_confirm := true;
    end if;

    v_next_payment_status := 'cash_pending';
    v_next_booking_status := case
      when v_allow_cash_confirm then 'confirmed'::public.booking_status
      else 'payment_verification_pending'::public.booking_status
    end;
  else
    if v_tx_ref is null then
      raise exception 'Transaction reference is required for % payments', p_payment_method
        using errcode = '22023';
    end if;

    v_next_payment_status := 'verification_pending';
    v_next_booking_status := 'payment_verification_pending';
  end if;

  insert into public.customer_payments (
    booking_id,
    customer_id,
    owner_id,
    payment_method,
    amount_bdt,
    transaction_reference,
    paid_at,
    evidence_storage_path,
    status
  ) values (
    v_booking.id,
    v_booking.customer_id,
    v_booking.owner_id,
    p_payment_method,
    p_amount_bdt,
    v_tx_ref,
    coalesce(p_paid_at, now()),
    nullif(trim(coalesce(p_evidence_storage_path, '')), ''),
    v_next_payment_status
  )
  returning id into v_new_payment_id;

  insert into public.payment_verification_history (
    customer_payment_id,
    booking_id,
    action,
    from_status,
    to_status,
    acted_by,
    notes
  ) values (
    v_new_payment_id,
    v_booking.id,
    'submitted',
    v_booking.payment_status,
    v_next_payment_status,
    p_customer_id,
    case
      when p_payment_method = 'cash_at_venue' then 'Customer selected cash at venue (pending collection)'
      else format('Submitted %s reference %s', p_payment_method, coalesce(v_tx_ref, 'N/A'))
    end
  );

  update public.bookings
  set status = v_next_booking_status,
      payment_status = v_next_payment_status,
      confirmed_at = case
        when v_next_booking_status = 'confirmed' and confirmed_at is null then now()
        else confirmed_at
      end
  where id = v_booking.id;

  if v_booking.status <> v_next_booking_status then
    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason, metadata
    ) values (
      v_booking.id,
      v_booking.status,
      v_next_booking_status,
      p_customer_id,
      'Customer submitted payment record',
      jsonb_build_object('customer_payment_id', v_new_payment_id, 'payment_method', p_payment_method)
    );
  end if;

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_booking.owner_id,
    'payment.submitted',
    'in_app',
    'Customer Payment Submitted',
    format('Payment record for %s (%s, ৳%s via %s) requires your verification.', v_booking.booking_reference, v_booking.turf_name, p_amount_bdt, p_payment_method),
    '/owner/payments',
    'sent'
  );

  return query select v_new_payment_id, v_booking.id, v_next_booking_status, v_next_payment_status;
end;
$$;

-- 4. Harden engine_owner_verify_payment state guards across all actions
create or replace function public.engine_owner_verify_payment(
  p_actor_id uuid,
  p_actor_role public.user_role,
  p_payment_id uuid,
  p_action text,
  p_notes text default null
)
returns table (
  payment_id uuid,
  booking_id uuid,
  booking_status public.booking_status,
  payment_status public.payment_status,
  commission_rate_snapshot numeric(5,2),
  commission_amount_bdt numeric(12,2)
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_payment record;
  v_booking record;
  v_global_rate numeric(5,2) := 10.00;
  v_owner_rate numeric(5,2);
  v_owner_eff_date date;
  v_effective_rate numeric(5,2);
  v_commission numeric(12,2);
  v_owner_payout numeric(12,2);
  v_dhaka_today date;
  v_setting_val jsonb;
  v_next_pay_status public.payment_status;
  v_next_bk_status public.booking_status;
  v_history_action text;
  v_clean_notes text;
  v_pay_minutes integer := 15;
begin
  select cp.id, cp.booking_id, cp.customer_id, cp.owner_id, cp.payment_method,
         cp.amount_bdt, cp.status
    into v_payment
  from public.customer_payments cp
  where cp.id = p_payment_id
  for update;

  if v_payment.id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.commission_rate_snapshot,
         b.commission_amount_bdt, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = v_payment.booking_id
  for update of b;

  if p_actor_role <> 'admin' and v_booking.owner_id <> p_actor_id then
    raise exception 'You can only verify payments for your own turfs' using errcode = '42501';
  end if;

  v_clean_notes := nullif(trim(coalesce(p_notes, '')), '');

  if p_action in ('verify', 'mark_cash_received') then
    if p_action = 'mark_cash_received' and v_payment.payment_method <> 'cash_at_venue' then
      raise exception 'Only cash-at-venue records can be marked as cash received'
        using errcode = '22023';
    end if;

    if p_action = 'verify' and v_payment.payment_method = 'cash_at_venue' then
      raise exception 'Use mark_cash_received for cash-at-venue bookings'
        using errcode = '22023';
    end if;

    if v_payment.status in ('verified', 'cash_received', 'refunded', 'rejected') then
      raise exception 'This payment record has already been finalized (status: %)', v_payment.status
        using errcode = '22023';
    end if;

    if v_booking.payment_status in ('verified', 'cash_received', 'refunded') then
      raise exception 'Booking payment is already finalized (status: %)', v_booking.payment_status
        using errcode = '22023';
    end if;

    if v_booking.status not in ('payment_verification_pending', 'accepted_awaiting_payment', 'confirmed', 'completed') then
      raise exception 'Cannot verify payment while booking is in status %', v_booking.status
        using errcode = '22023';
    end if;

    v_next_pay_status := case
      when p_action = 'mark_cash_received' then 'cash_received'::public.payment_status
      else 'verified'::public.payment_status
    end;
    v_next_bk_status := case
      when v_booking.status = 'completed' then 'completed'::public.booking_status
      else 'confirmed'::public.booking_status
    end;
    v_history_action := case
      when p_action = 'mark_cash_received' then 'cash_received'
      else 'verified'
    end;

    v_dhaka_today := (now() at time zone 'Asia/Dhaka')::date;

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'default_commission_percent';

    if v_setting_val is not null then
      begin
        v_global_rate := (v_setting_val #>> '{}')::numeric(5,2);
      exception when others then
        v_global_rate := 10.00;
      end;
    end if;

    select op.custom_commission_rate, op.custom_commission_effective_from
      into v_owner_rate, v_owner_eff_date
    from public.owner_profiles op
    where op.user_id = v_booking.owner_id;

    if v_owner_rate is not null and (v_owner_eff_date is null or v_owner_eff_date <= v_dhaka_today) then
      v_effective_rate := v_owner_rate;
    else
      v_effective_rate := v_global_rate;
    end if;

    v_effective_rate := coalesce(v_booking.commission_rate_snapshot, v_effective_rate);
    v_commission := round((v_booking.price_snapshot_bdt * v_effective_rate) / 100.0, 2);
    v_owner_payout := v_booking.price_snapshot_bdt - v_commission;

    update public.customer_payments
    set status = v_next_pay_status,
        verified_by = p_actor_id,
        verified_at = now(),
        rejection_reason = null
    where id = v_payment.id;

    insert into public.payment_verification_history (
      customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
    ) values (
      v_payment.id,
      v_booking.id,
      v_history_action,
      v_payment.status,
      v_next_pay_status,
      p_actor_id,
      coalesce(v_clean_notes, 'Payment receipt verified by turf owner')
    );

    update public.bookings
    set status = v_next_bk_status,
        payment_status = v_next_pay_status,
        payment_verified_at = coalesce(payment_verified_at, now()),
        confirmed_at = coalesce(confirmed_at, now()),
        commission_rate_snapshot = v_effective_rate,
        commission_amount_bdt = v_commission,
        owner_payout_bdt = v_owner_payout
    where id = v_booking.id;

    if v_booking.status <> v_next_bk_status then
      insert into public.booking_status_history (
        booking_id, from_status, to_status, changed_by, reason, metadata
      ) values (
        v_booking.id,
        v_booking.status,
        v_next_bk_status,
        p_actor_id,
        'Direct customer payment verified; booking confirmed',
        jsonb_build_object(
          'customer_payment_id', v_payment.id,
          'commission_rate_snapshot', v_effective_rate,
          'commission_amount_bdt', v_commission
        )
      );
    end if;

    insert into public.commission_ledger (
      booking_id,
      owner_id,
      entry_type,
      eligible_booking_amount_bdt,
      commission_rate,
      commission_amount_bdt,
      reason,
      created_by
    ) values (
      v_booking.id,
      v_booking.owner_id,
      'accrual',
      v_booking.price_snapshot_bdt,
      v_effective_rate,
      v_commission,
      format('Commission accrued on verified booking %s', v_booking.booking_reference),
      p_actor_id
    )
    on conflict (booking_id) where entry_type = 'accrual' and booking_id is not null do nothing;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'booking.confirmed',
      'in_app',
      'Payment Verified — Booking Confirmed',
      format('Your payment for %s at %s was verified. Your booking is now confirmed!', v_booking.booking_reference, v_booking.turf_name),
      '/account/bookings',
      'sent'
    );

    return query select
      v_payment.id,
      v_booking.id,
      v_next_bk_status,
      v_next_pay_status,
      v_effective_rate,
      v_commission;
    return;

  elsif p_action = 'reject' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Provide a payment rejection reason of at least 5 characters'
        using errcode = '22023';
    end if;

    if v_payment.status in ('verified', 'cash_received', 'refunded', 'rejected') then
      raise exception 'Payment record is already finalized (status: %)', v_payment.status
        using errcode = '22023';
    end if;

    if v_booking.status <> 'payment_verification_pending'
       or v_booking.payment_status in ('verified', 'cash_received', 'refunded') then
      raise exception 'Cannot reject payment while booking is in status %', v_booking.status
        using errcode = '22023';
    end if;

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'customer_payment_deadline_minutes';
    if v_setting_val is not null then
      begin
        v_pay_minutes := greatest(5, least(1440, (v_setting_val #>> '{}')::integer));
      exception when others then
        v_pay_minutes := 15;
      end;
    end if;

    update public.customer_payments
    set status = 'rejected',
        rejection_reason = v_clean_notes,
        verified_by = p_actor_id,
        verified_at = now()
    where id = v_payment.id;

    insert into public.payment_verification_history (
      customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
    ) values (
      v_payment.id, v_booking.id, 'rejected', v_payment.status, 'rejected', p_actor_id, v_clean_notes
    );

    update public.bookings
    set status = 'accepted_awaiting_payment',
        payment_status = 'rejected',
        payment_deadline_at = now() + make_interval(mins => v_pay_minutes)
    where id = v_booking.id;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason
    ) values (
      v_booking.id, v_booking.status, 'accepted_awaiting_payment', p_actor_id,
      format('Payment proof rejected: %s', v_clean_notes)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'payment.rejected',
      'in_app',
      'Payment Verification Rejected',
      format('Payment for %s was rejected (%s). Please resubmit valid payment proof within %s minutes.', v_booking.booking_reference, v_clean_notes, v_pay_minutes),
      '/account/bookings',
      'sent'
    );

    return query select
      v_payment.id,
      v_booking.id,
      'accepted_awaiting_payment'::public.booking_status,
      'rejected'::public.payment_status,
      v_booking.commission_rate_snapshot,
      v_booking.commission_amount_bdt;
    return;

  elsif p_action = 'request_evidence' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Explain what additional payment evidence is needed (min 5 characters)'
        using errcode = '22023';
    end if;

    if v_payment.status in ('verified', 'cash_received', 'refunded', 'rejected')
       or v_booking.status not in ('payment_verification_pending', 'accepted_awaiting_payment') then
      raise exception 'Cannot request evidence on a finalized or inactive payment'
        using errcode = '22023';
    end if;

    insert into public.payment_verification_history (
      customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
    ) values (
      v_payment.id, v_booking.id, 'additional_evidence_requested',
      v_payment.status, v_payment.status, p_actor_id, v_clean_notes
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'payment.evidence_requested',
      'in_app',
      'Additional Payment Evidence Requested',
      format('Turf owner requested more evidence for %s: %s', v_booking.booking_reference, v_clean_notes),
      '/account/bookings',
      'sent'
    );

    return query select
      v_payment.id,
      v_booking.id,
      v_booking.status,
      v_payment.status,
      v_booking.commission_rate_snapshot,
      v_booking.commission_amount_bdt;
    return;

  else
    raise exception 'Unsupported payment verification action' using errcode = '22023';
  end if;
end;
$$;

-- 5. Fix cross-month settlement/adjustment attribution in engine_generate_monthly_commission_statements
create or replace function public.engine_generate_monthly_commission_statements(
  p_admin_id uuid,
  p_statement_month date
)
returns table (
  statement_id uuid,
  owner_id uuid,
  statement_month date,
  total_commission_bdt numeric(12,2),
  total_settled_bdt numeric(12,2),
  outstanding_bdt numeric(12,2),
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_month_start_date date;
  v_next_month_date date;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_owner_row record;
  v_stmt_id uuid;
  v_outstanding numeric(12,2);
  v_stmt_status text;
begin
  v_month_start_date := date_trunc('month', p_statement_month)::date;
  v_next_month_date := (v_month_start_date + interval '1 month')::date;

  v_period_start := (v_month_start_date::timestamp at time zone 'Asia/Dhaka');
  v_period_end := (v_next_month_date::timestamp at time zone 'Asia/Dhaka');

  for v_owner_row in
    with month_owners as (
      select distinct cl.owner_id
      from public.commission_ledger cl
      left join public.commission_statements cs on cs.id = cl.statement_id
      where (cl.statement_id is not null and cs.statement_month = v_month_start_date)
         or (cl.statement_id is null and cl.created_at >= v_period_start and cl.created_at < v_period_end)
    )
    select
      mo.owner_id,
      coalesce(sum(case
        when cl.entry_type = 'accrual'
         and cl.created_at >= v_period_start
         and cl.created_at < v_period_end
        then cl.eligible_booking_amount_bdt else 0 end), 0)::numeric(12,2) as eligible_bdt,
      coalesce(sum(case
        when cl.entry_type = 'accrual'
         and cl.created_at >= v_period_start
         and cl.created_at < v_period_end
        then cl.commission_amount_bdt else 0 end), 0)::numeric(12,2) as accrual_bdt,
      coalesce(sum(case
        when cl.entry_type in ('adjustment', 'reversal')
         and (
           (cl.statement_id is not null and cs.statement_month = v_month_start_date)
           or (cl.statement_id is null and cl.created_at >= v_period_start and cl.created_at < v_period_end)
         )
        then cl.commission_amount_bdt else 0 end), 0)::numeric(12,2) as adj_bdt,
      coalesce(sum(case
        when cl.entry_type = 'settlement'
         and (
           (cl.statement_id is not null and cs.statement_month = v_month_start_date)
           or (cl.statement_id is null and cl.created_at >= v_period_start and cl.created_at < v_period_end)
         )
        then abs(cl.commission_amount_bdt) else 0 end), 0)::numeric(12,2) as settled_bdt
    from month_owners mo
    join public.commission_ledger cl on cl.owner_id = mo.owner_id
    left join public.commission_statements cs on cs.id = cl.statement_id
    group by mo.owner_id
  loop
    v_outstanding := greatest(0, v_owner_row.accrual_bdt + v_owner_row.adj_bdt - v_owner_row.settled_bdt);
    v_stmt_status := case
      when v_outstanding <= 0 then 'settled'
      when v_owner_row.settled_bdt > 0 then 'partially_paid'
      else 'issued'
    end;

    insert into public.commission_statements (
      owner_id,
      statement_month,
      period_start,
      period_end,
      total_eligible_bookings_bdt,
      total_commission_bdt,
      total_adjustments_bdt,
      total_settled_bdt,
      outstanding_bdt,
      status,
      issued_at,
      due_at
    ) values (
      v_owner_row.owner_id,
      v_month_start_date,
      v_period_start,
      v_period_end,
      v_owner_row.eligible_bdt,
      v_owner_row.accrual_bdt,
      v_owner_row.adj_bdt,
      v_owner_row.settled_bdt,
      v_outstanding,
      v_stmt_status,
      now(),
      v_period_end + interval '7 days'
    )
    on conflict (owner_id, statement_month) do update
      set total_eligible_bookings_bdt = excluded.total_eligible_bookings_bdt,
          total_commission_bdt = excluded.total_commission_bdt,
          total_adjustments_bdt = excluded.total_adjustments_bdt,
          total_settled_bdt = excluded.total_settled_bdt,
          outstanding_bdt = excluded.outstanding_bdt,
          status = excluded.status,
          issued_at = coalesce(public.commission_statements.issued_at, now())
    returning id into v_stmt_id;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_owner_row.owner_id,
      'commission.statement_generated',
      'in_app',
      format('Monthly Commission Statement (%s)', to_char(v_month_start_date, 'YYYY-MM')),
      format('Your commission statement for %s has been issued. Outstanding balance: ৳%s.', to_char(v_month_start_date, 'Mon YYYY'), v_outstanding),
      '/owner/commissions',
      'sent'
    );

    return query select
      v_stmt_id,
      v_owner_row.owner_id,
      v_month_start_date,
      v_owner_row.accrual_bdt,
      v_owner_row.settled_bdt,
      v_outstanding,
      v_stmt_status;
  end loop;

  return;
end;
$$;

-- 6. Notify active admins on owner settlement submission
create or replace function public.engine_owner_submit_commission_payment(
  p_owner_id uuid,
  p_amount_bdt numeric(12,2),
  p_payment_method public.payment_method,
  p_transaction_reference text,
  p_statement_id uuid default null,
  p_notes text default null
)
returns table (
  commission_payment_id uuid,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_clean_ref text;
  v_new_id uuid;
begin
  if p_amount_bdt <= 0 then
    raise exception 'Settlement amount must be greater than zero' using errcode = '22023';
  end if;

  v_clean_ref := nullif(trim(coalesce(p_transaction_reference, '')), '');
  if v_clean_ref is null or length(v_clean_ref) < 3 then
    raise exception 'Provide a valid settlement transaction reference (min 3 chars)'
      using errcode = '22023';
  end if;

  if p_statement_id is not null and not exists (
    select 1 from public.commission_statements cs
    where cs.id = p_statement_id and cs.owner_id = p_owner_id
  ) then
    raise exception 'Selected commission statement does not belong to your account'
      using errcode = '42501';
  end if;

  insert into public.commission_payments (
    owner_id,
    statement_id,
    amount_bdt,
    payment_method,
    transaction_reference,
    paid_at,
    status,
    submitted_by,
    notes
  ) values (
    p_owner_id,
    p_statement_id,
    p_amount_bdt,
    p_payment_method,
    v_clean_ref,
    now(),
    'submitted',
    p_owner_id,
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_new_id;

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, metadata, delivery_status)
  select
    u.id,
    'commission.settlement_submitted',
    'in_app',
    'Owner Commission Settlement Submitted',
    format('An owner submitted a commission settlement of ৳%s (Ref: %s) awaiting confirmation.', p_amount_bdt, v_clean_ref),
    '/admin/commissions',
    jsonb_build_object('commission_payment_id', v_new_id, 'owner_id', p_owner_id),
    'sent'
  from public.users u
  where u.role = 'admin' and u.status = 'active';

  return query select v_new_id, 'submitted'::text;
end;
$$;

-- 7. Restore pre-dispute booking status when admin resolves/closes a dispute
create or replace function public.engine_admin_resolve_dispute(
  p_admin_id uuid,
  p_dispute_id uuid,
  p_status text,
  p_resolution text default null,
  p_internal_notes text default null
)
returns table (
  dispute_id uuid,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_dispute record;
  v_prior_status public.booking_status;
begin
  if p_status not in ('under_review', 'resolved', 'closed') then
    raise exception 'Invalid dispute status'
      using errcode = '22023';
  end if;

  if p_status in ('resolved', 'closed') and length(trim(coalesce(p_resolution, ''))) < 10 then
    raise exception 'Provide a resolution summary of at least 10 characters'
      using errcode = '22023';
  end if;

  select d.*, b.booking_reference, b.owner_id, b.customer_id, b.status as booking_status
    into v_dispute
  from public.disputes d
  join public.bookings b on b.id = d.booking_id
  where d.id = p_dispute_id
  for update of d, b;

  if v_dispute.id is null then
    raise exception 'Dispute not found'
      using errcode = 'P0002';
  end if;

  update public.disputes
  set
    status = p_status,
    assigned_admin_id = coalesce(assigned_admin_id, p_admin_id),
    resolution = coalesce(nullif(trim(coalesce(p_resolution, '')), ''), resolution),
    internal_notes = coalesce(nullif(trim(coalesce(p_internal_notes, '')), ''), internal_notes),
    resolved_by = case when p_status in ('resolved', 'closed') then p_admin_id else resolved_by end,
    resolved_at = case when p_status in ('resolved', 'closed') then now() else resolved_at end
  where id = p_dispute_id;

  -- Restore pre-dispute booking status when dispute is resolved/closed
  if p_status in ('resolved', 'closed') and v_dispute.booking_status = 'disputed' then
    select h.from_status into v_prior_status
    from public.booking_status_history h
    where h.booking_id = v_dispute.booking_id
      and h.to_status = 'disputed'
      and h.from_status is not null
    order by h.created_at desc
    limit 1;

    if v_prior_status is not null and v_prior_status <> 'disputed' then
      update public.bookings
      set status = v_prior_status
      where id = v_dispute.booking_id;

      insert into public.booking_status_history (
        booking_id, from_status, to_status, changed_by, reason, metadata
      )
      values (
        v_dispute.booking_id,
        'disputed',
        v_prior_status,
        p_admin_id,
        'Dispute ' || p_status || ': ' || trim(p_resolution),
        jsonb_build_object('dispute_id', p_dispute_id)
      );
    end if;
  end if;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_dispute.customer_id,
    'dispute_updated',
    'in_app',
    'Dispute ' || replace(p_status, '_', ' ') || ': ' || v_dispute.booking_reference,
    coalesce(nullif(trim(coalesce(p_resolution, '')), ''), 'Your dispute is currently under administrator review.'),
    '/account/support',
    jsonb_build_object('dispute_id', p_dispute_id, 'status', p_status),
    'sent'
  );

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_dispute.owner_id,
    'dispute_updated',
    'in_app',
    'Dispute ' || replace(p_status, '_', ' ') || ': ' || v_dispute.booking_reference,
    coalesce(nullif(trim(coalesce(p_resolution, '')), ''), 'Administrator updated the dispute status.'),
    '/owner/disputes',
    jsonb_build_object('dispute_id', p_dispute_id, 'status', p_status),
    'sent'
  );

  return query select p_dispute_id, p_status;
end;
$$;

revoke all on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.engine_decide_cancellation(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_generate_monthly_commission_statements(uuid, date) from public, anon, authenticated;
revoke all on function public.engine_owner_submit_commission_payment(uuid, numeric, public.payment_method, text, uuid, text) from public, anon, authenticated;
revoke all on function public.engine_admin_resolve_dispute(uuid, uuid, text, text, text) from public, anon, authenticated;

grant execute on function public.engine_create_booking_request(uuid, uuid, date, timestamptz, timestamptz, text, text) to service_role;
grant execute on function public.engine_decide_cancellation(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text) to service_role;
grant execute on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_generate_monthly_commission_statements(uuid, date) to service_role;
grant execute on function public.engine_owner_submit_commission_payment(uuid, numeric, public.payment_method, text, uuid, text) to service_role;
grant execute on function public.engine_admin_resolve_dispute(uuid, uuid, text, text, text) to service_role;
