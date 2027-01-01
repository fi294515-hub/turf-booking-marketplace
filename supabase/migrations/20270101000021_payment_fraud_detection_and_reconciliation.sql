-- ============================================================================
-- Migration 0021: Payment Fraud Detection, Duplicate Reference / Reused
-- Screenshot Flagging, Dispute Evidence Storage & Manual Financial Reconciliation
-- ============================================================================

-- 1. Extend customer_payments with duplicate detection, SHA-256 evidence hash,
--    fraud risk metadata, and manual financial reconciliation tracking
alter table public.customer_payments
  add column if not exists evidence_sha256 text,
  add column if not exists normalized_tx_ref text generated always as (
    nullif(upper(regexp_replace(trim(coalesce(transaction_reference, '')), '\s+', '', 'g')), '')
  ) stored,
  add column if not exists fraud_flags jsonb not null default '[]'::jsonb,
  add column if not exists fraud_risk_level text not null default 'none'
    check (fraud_risk_level in ('none', 'medium', 'high')),
  add column if not exists reconciliation_status text not null default 'pending'
    check (reconciliation_status in ('pending', 'matched', 'discrepancy', 'waived')),
  add column if not exists reconciled_by uuid references public.users(id) on delete set null,
  add column if not exists reconciled_at timestamptz,
  add column if not exists reconciliation_notes text;

create index if not exists customer_payments_norm_tx_ref_idx
  on public.customer_payments (payment_method, normalized_tx_ref)
  where normalized_tx_ref is not null;

create index if not exists customer_payments_evidence_sha256_idx
  on public.customer_payments (evidence_sha256)
  where evidence_sha256 is not null;

create index if not exists customer_payments_fraud_risk_idx
  on public.customer_payments (fraud_risk_level, created_at desc)
  where fraud_risk_level <> 'none';

create index if not exists customer_payments_reconciled_by_idx
  on public.customer_payments (reconciled_by)
  where reconciled_by is not null;

create index if not exists customer_payments_reconciliation_status_idx
  on public.customer_payments (reconciliation_status, created_at desc);

-- 2. Extend disputes with structured evidence paths and resolution evidence notes
alter table public.disputes
  add column if not exists evidence_storage_paths text[] not null default '{}',
  add column if not exists resolution_evidence_notes text;

-- 3. Drop old 7-arg signature of engine_submit_customer_payment so the 8-arg
--    version with default p_evidence_sha256 is unambiguous
drop function if exists public.engine_submit_customer_payment(
  uuid, uuid, public.payment_method, numeric, text, timestamptz, text
);

create or replace function public.engine_submit_customer_payment(
  p_customer_id uuid,
  p_booking_id uuid,
  p_payment_method public.payment_method,
  p_amount_bdt numeric(12,2),
  p_transaction_reference text default null,
  p_paid_at timestamptz default null,
  p_evidence_storage_path text default null,
  p_evidence_sha256 text default null
)
returns table (
  payment_id uuid,
  booking_id uuid,
  booking_status public.booking_status,
  payment_status public.payment_status,
  fraud_risk_level text,
  fraud_flags jsonb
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
  v_norm_tx_ref text;
  v_clean_sha text;
  v_effective_paid_at timestamptz;
  v_flags jsonb := '[]'::jsonb;
  v_risk text := 'none';
  v_dup_tx_ids uuid[];
  v_dup_sha_ids uuid[];
  v_pair_anomaly_count integer := 0;
  v_admin record;
begin
  select b.id, b.booking_reference, b.customer_id, b.owner_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.payment_deadline_at,
         b.slot_start, b.created_at, t.name as turf_name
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

  if v_booking.slot_start <= now() then
    raise exception 'Cannot submit payment after the scheduled session start time has passed'
      using errcode = '22023';
  end if;

  if v_booking.payment_deadline_at is not null
     and v_booking.payment_deadline_at <= now()
     and v_booking.status = 'accepted_awaiting_payment' then
    raise exception 'Payment deadline for this booking has expired and the hold can no longer accept payment'
      using errcode = '22023';
  end if;

  if p_amount_bdt < v_booking.price_snapshot_bdt then
    raise exception 'Submitted payment amount (৳%) is less than booking price snapshot (৳%)',
      p_amount_bdt, v_booking.price_snapshot_bdt
      using errcode = '22023';
  end if;

  v_tx_ref := nullif(trim(coalesce(p_transaction_reference, '')), '');
  v_norm_tx_ref := nullif(upper(regexp_replace(coalesce(v_tx_ref, ''), '\s+', '', 'g')), '');
  v_clean_sha := nullif(lower(trim(coalesce(p_evidence_sha256, ''))), '');
  v_effective_paid_at := coalesce(p_paid_at, now());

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

    -- Fraud check 1: Duplicate transaction reference across a different booking
    if v_norm_tx_ref is not null then
      select array_agg(cp.id) into v_dup_tx_ids
      from public.customer_payments cp
      where cp.payment_method = p_payment_method
        and cp.normalized_tx_ref = v_norm_tx_ref
        and cp.booking_id <> v_booking.id;

      if v_dup_tx_ids is not null and array_length(v_dup_tx_ids, 1) > 0 then
        v_flags := v_flags || jsonb_build_array(
          jsonb_build_object(
            'code', 'duplicate_transaction_reference',
            'severity', 'high',
            'message', format('Transaction reference %s was already submitted on another booking', v_tx_ref),
            'matched_payment_ids', to_jsonb(v_dup_tx_ids)
          )
        );
        v_risk := 'high';
      end if;
    end if;

    -- Fraud check 2: Reused payment screenshot (identical SHA-256 across another booking)
    if v_clean_sha is not null then
      select array_agg(cp.id) into v_dup_sha_ids
      from public.customer_payments cp
      where cp.evidence_sha256 = v_clean_sha
        and cp.booking_id <> v_booking.id;

      if v_dup_sha_ids is not null and array_length(v_dup_sha_ids, 1) > 0 then
        v_flags := v_flags || jsonb_build_array(
          jsonb_build_object(
            'code', 'reused_payment_screenshot',
            'severity', 'high',
            'message', 'Uploaded payment screenshot matches an image already submitted for a different booking',
            'matched_payment_ids', to_jsonb(v_dup_sha_ids)
          )
        );
        v_risk := 'high';
      end if;
    end if;

    -- Fraud check 3: Suspicious payment timestamp (>24h before booking creation or >10m in future)
    if v_effective_paid_at < (v_booking.created_at - interval '24 hours')
       or v_effective_paid_at > (now() + interval '10 minutes') then
      v_flags := v_flags || jsonb_build_array(
        jsonb_build_object(
          'code', 'suspicious_payment_timestamp',
          'severity', 'medium',
          'message', 'Reported payment timestamp falls outside the expected booking window'
        )
      );
      if v_risk = 'none' then v_risk := 'medium'; end if;
    end if;

    -- Fraud check 4: Repeated owner/customer cancellation or dispute anomaly (potential collusion review)
    select count(*)::integer into v_pair_anomaly_count
    from public.bookings b_hist
    where b_hist.customer_id = v_booking.customer_id
      and b_hist.owner_id = v_booking.owner_id
      and b_hist.id <> v_booking.id
      and b_hist.created_at >= now() - interval '30 days'
      and b_hist.status in ('cancelled', 'disputed', 'rejected');

    if v_pair_anomaly_count >= 3 then
      v_flags := v_flags || jsonb_build_array(
        jsonb_build_object(
          'code', 'collusion_review_recommended',
          'severity', 'medium',
          'message', format('%s cancelled/rejected/disputed bookings between this customer and owner in the past 30 days', v_pair_anomaly_count)
        )
      );
      if v_risk = 'none' then v_risk := 'medium'; end if;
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
    evidence_sha256,
    fraud_flags,
    fraud_risk_level,
    status
  ) values (
    v_booking.id,
    v_booking.customer_id,
    v_booking.owner_id,
    p_payment_method,
    p_amount_bdt,
    v_tx_ref,
    v_effective_paid_at,
    nullif(trim(coalesce(p_evidence_storage_path, '')), ''),
    v_clean_sha,
    v_flags,
    v_risk,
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
      when v_risk <> 'none' then format('Submitted %s reference %s [FLAGGED: %s]', p_payment_method, coalesce(v_tx_ref, 'N/A'), v_risk)
      else format('Submitted %s reference %s (supporting evidence only; awaiting owner account verification)', p_payment_method, coalesce(v_tx_ref, 'N/A'))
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
      'Customer submitted direct payment record (awaiting owner verification)',
      jsonb_build_object(
        'customer_payment_id', v_new_payment_id,
        'payment_method', p_payment_method,
        'fraud_risk_level', v_risk
      )
    );
  end if;

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_booking.owner_id,
    'payment.submitted',
    'in_app',
    case when v_risk = 'high' then '⚠ Flagged Payment Submitted — Verify Statement Carefully' else 'Customer Payment Submitted' end,
    format('Payment record for %s (%s, ৳%s via %s) requires verification in your actual account statement. Screenshots are supporting evidence only.', v_booking.booking_reference, v_booking.turf_name, p_amount_bdt, p_payment_method),
    '/owner/payments',
    'sent'
  );

  -- Alert all active admins immediately when high-risk fraud indicators trigger
  if v_risk = 'high' then
    for v_admin in
      select id from public.users where role = 'admin' and status = 'active'
    loop
      insert into public.notifications (user_id, event_type, channel, title, body, action_url, metadata, delivery_status)
      values (
        v_admin.id,
        'security.payment_fraud_flag',
        'in_app',
        'High-Risk Payment Fraud Flag Detected',
        format('Booking %s (%s, ৳%s) triggered high-risk fraud flags (duplicate TrxID or reused screenshot). Review in Admin Payments.', v_booking.booking_reference, v_booking.turf_name, p_amount_bdt),
        '/admin/payments',
        jsonb_build_object('payment_id', v_new_payment_id, 'booking_id', v_booking.id, 'fraud_flags', v_flags),
        'sent'
      );
    end loop;

    insert into public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, after_state, reason
    ) values (
      p_customer_id,
      'customer',
      'payment.fraud_flag_raised',
      'customer_payments',
      v_new_payment_id,
      jsonb_build_object('booking_id', v_booking.id, 'fraud_risk_level', v_risk, 'fraud_flags', v_flags),
      'Automated duplicate reference / reused evidence fraud check'
    );
  end if;

  return query select v_new_payment_id, v_booking.id, v_next_booking_status, v_next_payment_status, v_risk, v_flags;
end;
$$;

-- 4. Update engine_owner_verify_payment to require explicit statement attestation
--    note (min 10 chars) before verifying any high-risk flagged payment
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
  v_booking_id uuid;
  v_booking record;
  v_payment record;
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
  select cp.booking_id into v_booking_id
  from public.customer_payments cp
  where cp.id = p_payment_id;

  if v_booking_id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.commission_rate_snapshot,
         b.commission_amount_bdt, b.payment_deadline_at, b.slot_start,
         t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = v_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  select cp.id, cp.booking_id, cp.customer_id, cp.owner_id, cp.payment_method,
         cp.amount_bdt, cp.status, cp.created_at, cp.fraud_risk_level, cp.fraud_flags
    into v_payment
  from public.customer_payments cp
  where cp.id = p_payment_id
    and cp.booking_id = v_booking.id
  for update of cp;

  if v_payment.id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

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

    if v_booking.status = 'expired' then
      raise exception 'Booking % has already expired and its slot hold was released. Late payment verification is rejected; use the authorized admin late-payment recovery procedure if the slot is still open.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    if v_booking.status not in ('payment_verification_pending', 'accepted_awaiting_payment', 'confirmed', 'completed') then
      raise exception 'Cannot verify payment while booking is in status %', v_booking.status
        using errcode = '22023';
    end if;

    if v_booking.status = 'accepted_awaiting_payment'
       and v_booking.payment_deadline_at is not null
       and v_booking.payment_deadline_at <= now() then
      raise exception 'Payment deadline for booking % expired before verification. Late verification is rejected to prevent resurrecting an overdue hold.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    if v_payment.payment_method <> 'cash_at_venue'
       and v_booking.payment_deadline_at is not null
       and v_payment.created_at > v_booking.payment_deadline_at then
      raise exception 'Payment evidence for booking % arrived after the payment deadline and cannot be verified normally.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    if v_payment.payment_method <> 'cash_at_venue'
       and v_booking.status = 'payment_verification_pending'
       and v_booking.slot_start <= now() then
      raise exception 'Cannot verify unconfirmed prepayment for booking % after session kickoff time has passed.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    -- Heightened fraud guard: high-risk flagged payments require an explicit attestation note (>= 10 chars)
    if v_payment.fraud_risk_level = 'high' and (v_clean_notes is null or length(v_clean_notes) < 10) then
      raise exception 'This payment has high-risk fraud flags (duplicate TrxID or reused screenshot). Provide a written statement verification note of at least 10 characters confirming funds were received in your account.'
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
      coalesce(v_clean_notes, 'Payment receipt personally verified in owner account')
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
          'commission_amount_bdt', v_commission,
          'fraud_risk_level', v_payment.fraud_risk_level
        )
      );
    end if;

    if v_payment.fraud_risk_level <> 'none' then
      insert into public.audit_logs (
        actor_id, actor_role, action, entity_type, entity_id, after_state, reason
      ) values (
        p_actor_id,
        p_actor_role,
        'payment.flagged_payment_verified',
        'customer_payments',
        v_payment.id,
        jsonb_build_object(
          'booking_id', v_booking.id,
          'fraud_risk_level', v_payment.fraud_risk_level,
          'fraud_flags', v_payment.fraud_flags
        ),
        coalesce(v_clean_notes, 'Flagged payment verified by owner')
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

    if v_booking.slot_start <= now() then
      raise exception 'Cannot reopen payment window for booking % after session start time has passed', v_booking.booking_reference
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
        payment_deadline_at = least(v_booking.slot_start, now() + make_interval(mins => v_pay_minutes))
    where id = v_booking.id;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason
    ) values (
      v_booking.id, v_booking.status, 'accepted_awaiting_payment', p_actor_id,
      format('Payment submission rejected: %s', v_clean_notes)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'payment.rejected',
      'in_app',
      'Payment Verification Rejected',
      format('Payment for %s was rejected (%s). Please resubmit valid payment details and supporting evidence within %s minutes.', v_booking.booking_reference, v_clean_notes, v_pay_minutes),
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
       or v_booking.status not in ('payment_verification_pending', 'accepted_awaiting_payment')
       or (v_booking.status = 'accepted_awaiting_payment' and v_booking.payment_deadline_at is not null and v_booking.payment_deadline_at <= now()) then
      raise exception 'Cannot request evidence on a finalized, expired, or inactive payment'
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

-- 5. Manual Financial Reconciliation RPC (Admin-only, immutable audit log)
create or replace function public.engine_admin_reconcile_payment(
  p_admin_id uuid,
  p_payment_id uuid,
  p_reconciliation_status text,
  p_notes text
)
returns table (
  payment_id uuid,
  reconciliation_status text,
  reconciled_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_admin record;
  v_payment record;
  v_clean_notes text;
  v_now timestamptz := now();
begin
  v_clean_notes := trim(coalesce(p_notes, ''));
  if length(v_clean_notes) < 5 then
    raise exception 'Provide reconciliation notes of at least 5 characters'
      using errcode = '22023';
  end if;

  if p_reconciliation_status not in ('matched', 'discrepancy', 'waived') then
    raise exception 'Unsupported reconciliation status: %', p_reconciliation_status
      using errcode = '22023';
  end if;

  select u.id, u.role, u.status into v_admin
  from public.users u
  where u.id = p_admin_id;

  if v_admin.id is null or v_admin.role <> 'admin' or v_admin.status <> 'active' then
    raise exception 'Only an active administrator can reconcile payment records'
      using errcode = '42501';
  end if;

  select cp.id, cp.booking_id, cp.reconciliation_status, cp.reconciliation_notes, cp.fraud_risk_level
    into v_payment
  from public.customer_payments cp
  where cp.id = p_payment_id
  for update;

  if v_payment.id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

  update public.customer_payments
  set reconciliation_status = p_reconciliation_status,
      reconciled_by = p_admin_id,
      reconciled_at = v_now,
      reconciliation_notes = v_clean_notes
  where id = v_payment.id;

  insert into public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, before_state, after_state, reason
  ) values (
    p_admin_id,
    'admin',
    'payment.reconciled',
    'customer_payments',
    v_payment.id,
    jsonb_build_object(
      'reconciliation_status', v_payment.reconciliation_status,
      'reconciliation_notes', v_payment.reconciliation_notes
    ),
    jsonb_build_object(
      'reconciliation_status', p_reconciliation_status,
      'reconciliation_notes', v_clean_notes,
      'fraud_risk_level', v_payment.fraud_risk_level
    ),
    v_clean_notes
  );

  return query select v_payment.id, p_reconciliation_status, v_now;
end;
$$;

revoke all on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_admin_reconcile_payment(uuid, uuid, text, text) from public, anon, authenticated;

grant execute on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text, text) to service_role;
grant execute on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_admin_reconcile_payment(uuid, uuid, text, text) to service_role;
