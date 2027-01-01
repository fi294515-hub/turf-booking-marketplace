-- ============================================================================
-- Migration 0026: Commission Accounting & Reconciliation (#9), Disaster Recovery
-- Verification Logs & Private Financial Archive (#10), Owner KYC/KYB Verification
-- & Turf Publication Gate (#11), and Anti-Collusion Monitoring (#12)
-- ============================================================================

-- ============================================================================
-- PART A (Finding #9): Commission Accounting, Idempotency & Reconciliation
-- ============================================================================

alter table public.commission_ledger
  add column if not exists idempotency_key text,
  add column if not exists commission_payment_id uuid references public.commission_payments(id) on delete restrict,
  add column if not exists refund_request_id uuid references public.refund_requests(id) on delete restrict,
  add column if not exists source_event text;

create unique index if not exists commission_ledger_idempotency_key_uidx
  on public.commission_ledger (idempotency_key)
  where idempotency_key is not null;

create index if not exists commission_ledger_commission_payment_idx
  on public.commission_ledger (commission_payment_id)
  where commission_payment_id is not null;

create index if not exists commission_ledger_refund_request_idx
  on public.commission_ledger (refund_request_id)
  where refund_request_id is not null;

alter table public.commission_payments
  add column if not exists idempotency_key text,
  add column if not exists normalized_tx_ref text generated always as (
    nullif(upper(regexp_replace(trim(coalesce(transaction_reference, '')), '\s+', '', 'g')), '')
  ) stored,
  add column if not exists reversed_by uuid references public.users(id) on delete set null,
  add column if not exists reversed_at timestamptz,
  add column if not exists reversal_reason text;

do $$
declare
  v_conname text;
begin
  select c.conname into v_conname
  from pg_constraint c
  where c.conrelid = 'public.commission_payments'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%status%';

  if v_conname is not null then
    execute format('alter table public.commission_payments drop constraint %I', v_conname);
  end if;
end;
$$;

alter table public.commission_payments
  add constraint commission_payments_status_check
    check (status in ('submitted', 'confirmed', 'rejected', 'reversed'));

create unique index if not exists commission_payments_idempotency_key_uidx
  on public.commission_payments (idempotency_key)
  where idempotency_key is not null;

create unique index if not exists commission_payments_active_tx_ref_uidx
  on public.commission_payments (owner_id, payment_method, normalized_tx_ref)
  where status in ('submitted', 'confirmed') and normalized_tx_ref is not null;

create index if not exists commission_payments_reversed_by_idx
  on public.commission_payments (reversed_by)
  where reversed_by is not null;

-- Seed explicit, configurable commission accounting policy
insert into public.platform_settings (key, value, description)
values (
  'commission_accounting_policy',
  jsonb_build_object(
    'accrualTrigger', 'payment_verified',
    'reverseOnCancellation', true,
    'reverseOnRefundApproved', true,
    'noShowCommissionRule', 'keep_accrual',
    'requireSessionEndForCompletion', true
  ),
  'Explicit commission lifecycle accounting rules: accrualTrigger (payment_verified|booking_completed), cancellation/refund reversal rules, no-show treatment, and completion guard.'
)
on conflict (key) do nothing;

-- Internal helper: fetch commission accounting policy safely
create or replace function private.get_commission_accounting_policy()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_val jsonb;
begin
  select ps.value into v_val
  from public.platform_settings ps
  where ps.key = 'commission_accounting_policy';

  return coalesce(
    v_val,
    jsonb_build_object(
      'accrualTrigger', 'payment_verified',
      'reverseOnCancellation', true,
      'reverseOnRefundApproved', true,
      'noShowCommissionRule', 'keep_accrual',
      'requireSessionEndForCompletion', true
    )
  );
end;
$$;

-- Internal helper: idempotently accrue booking commission into immutable ledger
create or replace function private.accrue_booking_commission(
  p_booking_id uuid,
  p_actor_id uuid,
  p_source_event text
)
returns table (
  commission_rate numeric(5,2),
  commission_amount_bdt numeric(12,2),
  ledger_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_booking record;
  v_global_rate numeric(5,2) := 10.00;
  v_owner_rate numeric(5,2);
  v_owner_eff_date date;
  v_effective_rate numeric(5,2);
  v_commission numeric(12,2);
  v_owner_payout numeric(12,2);
  v_dhaka_today date;
  v_setting_val jsonb;
  v_idem_key text;
  v_existing_id uuid;
  v_new_id uuid;
begin
  select b.id, b.booking_reference, b.owner_id, b.price_snapshot_bdt,
         b.commission_rate_snapshot, b.commission_amount_bdt
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found for commission accrual' using errcode = 'P0002';
  end if;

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

  -- Preserve historical snapshotted rate if already locked on booking
  v_effective_rate := coalesce(v_booking.commission_rate_snapshot, v_effective_rate);
  v_commission := round((v_booking.price_snapshot_bdt * v_effective_rate) / 100.0, 2);
  v_owner_payout := v_booking.price_snapshot_bdt - v_commission;

  update public.bookings
  set commission_rate_snapshot = v_effective_rate,
      commission_amount_bdt = v_commission,
      owner_payout_bdt = v_owner_payout
  where id = v_booking.id;

  v_idem_key := format('accrual:booking:%s', v_booking.id);

  select cl.id into v_existing_id
  from public.commission_ledger cl
  where (cl.idempotency_key = v_idem_key)
     or (cl.booking_id = v_booking.id and cl.entry_type = 'accrual')
  limit 1;

  if v_existing_id is not null then
    return query select v_effective_rate, v_commission, v_existing_id;
    return;
  end if;

  insert into public.commission_ledger (
    booking_id,
    owner_id,
    entry_type,
    eligible_booking_amount_bdt,
    commission_rate,
    commission_amount_bdt,
    reason,
    idempotency_key,
    source_event,
    created_by
  ) values (
    v_booking.id,
    v_booking.owner_id,
    'accrual',
    v_booking.price_snapshot_bdt,
    v_effective_rate,
    v_commission,
    format('Commission accrued (%s) for booking %s', p_source_event, v_booking.booking_reference),
    v_idem_key,
    p_source_event,
    p_actor_id
  )
  on conflict (booking_id) where entry_type = 'accrual' and booking_id is not null do nothing
  returning id into v_new_id;

  if v_new_id is null then
    select cl.id into v_new_id
    from public.commission_ledger cl
    where cl.booking_id = v_booking.id and cl.entry_type = 'accrual'
    limit 1;
  end if;

  return query select v_effective_rate, v_commission, v_new_id;
end;
$$;

-- Internal helper: idempotently reverse accrued commission on cancellation/refund/no-show
create or replace function private.reverse_booking_commission(
  p_booking_id uuid,
  p_actor_id uuid,
  p_source_event text,
  p_idempotency_key text,
  p_reason text,
  p_refund_request_id uuid default null,
  p_refund_ratio numeric default 1.0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
  v_existing_id uuid;
  v_net_accrued numeric(12,2);
  v_original_accrual numeric(12,2);
  v_target_reversal numeric(12,2);
  v_clamped_ratio numeric;
  v_new_id uuid;
begin
  if p_idempotency_key is not null then
    select cl.id into v_existing_id
    from public.commission_ledger cl
    where cl.idempotency_key = p_idempotency_key
    limit 1;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  select b.id, b.booking_reference, b.owner_id, b.commission_rate_snapshot
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    return null;
  end if;

  select
    coalesce(sum(cl.commission_amount_bdt) filter (where cl.entry_type = 'accrual'), 0)::numeric(12,2),
    coalesce(sum(cl.commission_amount_bdt) filter (where cl.entry_type in ('accrual', 'reversal')), 0)::numeric(12,2)
  into v_original_accrual, v_net_accrued
  from public.commission_ledger cl
  where cl.booking_id = p_booking_id;

  -- Nothing accrued or already fully reversed: do not over-reverse
  if v_net_accrued <= 0 then
    return null;
  end if;

  v_clamped_ratio := least(1.0, greatest(0.0, coalesce(p_refund_ratio, 1.0)));
  v_target_reversal := least(v_net_accrued, round(v_original_accrual * v_clamped_ratio, 2));

  if v_target_reversal <= 0 then
    return null;
  end if;

  insert into public.commission_ledger (
    booking_id,
    owner_id,
    refund_request_id,
    entry_type,
    eligible_booking_amount_bdt,
    commission_rate,
    commission_amount_bdt,
    reason,
    idempotency_key,
    source_event,
    created_by
  ) values (
    v_booking.id,
    v_booking.owner_id,
    p_refund_request_id,
    'reversal',
    0.00,
    coalesce(v_booking.commission_rate_snapshot, 0.00),
    -v_target_reversal,
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), format('Commission reversed (%s) for booking %s', p_source_event, v_booking.booking_reference)),
    p_idempotency_key,
    p_source_event,
    p_actor_id
  )
  on conflict (idempotency_key) where idempotency_key is not null do nothing
  returning id into v_new_id;

  return v_new_id;
end;
$$;

-- Update engine_owner_verify_payment to obey commission_accounting_policy.accrualTrigger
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
  v_policy jsonb;
  v_accrual_trigger text;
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

    -- Always snapshot applicable commission rate when payment is verified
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

    v_policy := private.get_commission_accounting_policy();
    v_accrual_trigger := coalesce(v_policy ->> 'accrualTrigger', 'payment_verified');

    -- Accrue immediately if policy is payment_verified OR booking is already completed
    if v_accrual_trigger = 'payment_verified' or v_next_bk_status = 'completed' then
      perform private.accrue_booking_commission(v_booking.id, p_actor_id, 'payment_verified');
    end if;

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
          'commission_accrual_trigger', v_accrual_trigger,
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

-- Update engine_mark_booking_completed: guard premature completion + finalize completion-based commission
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
#variable_conflict use_column
declare
  v_booking record;
  v_policy jsonb;
  v_require_session_end boolean := true;
begin
  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status,
         b.payment_status, b.slot_end, t.name as turf_name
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

  v_policy := private.get_commission_accounting_policy();
  v_require_session_end := coalesce((v_policy ->> 'requireSessionEndForCompletion')::boolean, true);

  -- Prevent owners from prematurely marking future/in-progress sessions completed
  if v_require_session_end and p_actor_role <> 'admin' and v_booking.slot_end > now() then
    raise exception 'Cannot mark booking % completed before the scheduled session end time has passed', v_booking.booking_reference
      using errcode = '22023';
  end if;

  update public.bookings
  set status = 'completed',
      completed_at = now()
  where id = v_booking.id;

  -- Finalize commission accrual if payment is verified/cash_received (idempotent)
  if v_booking.payment_status in ('verified', 'cash_received') then
    perform private.accrue_booking_commission(v_booking.id, p_actor_id, 'booking_completed');
  end if;

  insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason)
  values (
    v_booking.id,
    v_booking.status,
    'completed',
    p_actor_id,
    'Session marked completed'
  );

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_booking.customer_id,
    'booking.completed',
    'in_app',
    'Session Completed — Leave a Review',
    format('Your session %s at %s is complete. Share your experience with a verified review!', v_booking.booking_reference, v_booking.turf_name),
    '/account/bookings',
    'sent'
  );

  return query select v_booking.id, 'completed'::public.booking_status;
end;
$$;

-- Update engine_decide_cancellation: automatically reverse accrued commission on approved cancellation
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
  v_policy jsonb;
  v_reverse_on_cancel boolean := true;
  v_reversal_id uuid;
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

    v_policy := private.get_commission_accounting_policy();
    v_reverse_on_cancel := coalesce((v_policy ->> 'reverseOnCancellation')::boolean, true);

    if v_reverse_on_cancel then
      v_reversal_id := private.reverse_booking_commission(
        v_booking.id,
        p_actor_id,
        'booking_cancelled',
        format('reversal:cancel:%s', v_booking.id),
        format('Automatic commission reversal on approved cancellation for booking %s', v_booking.booking_reference),
        null,
        1.0
      );
    end if;

    insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, reason, metadata)
    values (
      v_booking.id,
      v_booking.status,
      'cancelled',
      p_actor_id,
      coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Cancellation request approved'),
      jsonb_build_object('commission_reversal_ledger_id', v_reversal_id)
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

-- Update engine_admin_decide_refund_request: automatically record idempotent commission reversal on refund approval/processing
create or replace function public.engine_admin_decide_refund_request(
  p_admin_id uuid,
  p_refund_request_id uuid,
  p_decision text,
  p_resolution_notes text
)
returns table (
  refund_request_id uuid,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_req record;
  v_policy jsonb;
  v_reverse_on_refund boolean := true;
  v_ratio numeric := 1.0;
begin
  if p_decision not in ('approved', 'rejected', 'processed') then
    raise exception 'Invalid refund decision'
      using errcode = '22023';
  end if;

  if length(trim(coalesce(p_resolution_notes, ''))) < 5 then
    raise exception 'Provide resolution notes of at least 5 characters'
      using errcode = '22023';
  end if;

  select rr.*, b.booking_reference, b.owner_id, b.price_snapshot_bdt
    into v_req
  from public.refund_requests rr
  join public.bookings b on b.id = rr.booking_id
  where rr.id = p_refund_request_id
  for update of rr;

  if v_req.id is null then
    raise exception 'Refund request not found'
      using errcode = 'P0002';
  end if;

  if p_decision in ('approved', 'rejected') and v_req.status <> 'pending' then
    raise exception 'Only pending refund requests can be approved or rejected'
      using errcode = '22023';
  end if;

  if p_decision = 'processed' and v_req.status not in ('pending', 'approved') then
    raise exception 'Refund request cannot be marked processed from status %', v_req.status
      using errcode = '22023';
  end if;

  update public.refund_requests
  set
    status = p_decision,
    reviewed_by = p_admin_id,
    reviewed_at = now(),
    resolution_notes = trim(p_resolution_notes)
  where id = p_refund_request_id;

  if p_decision in ('approved', 'processed') then
    v_policy := private.get_commission_accounting_policy();
    v_reverse_on_refund := coalesce((v_policy ->> 'reverseOnRefundApproved')::boolean, true);

    if v_reverse_on_refund then
      if coalesce(v_req.price_snapshot_bdt, 0) > 0 then
        v_ratio := least(1.0, greatest(0.0, v_req.amount_bdt / v_req.price_snapshot_bdt));
      end if;

      perform private.reverse_booking_commission(
        v_req.booking_id,
        p_admin_id,
        'refund_approved',
        format('reversal:refund:%s', v_req.id),
        format('Automatic commission reversal on %s refund (৳%s) for booking %s', p_decision, v_req.amount_bdt, v_req.booking_reference),
        v_req.id,
        v_ratio
      );
    end if;
  end if;

  if p_decision = 'processed' then
    update public.bookings
    set payment_status = 'refunded'
    where id = v_req.booking_id;
  end if;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_req.customer_id,
    'refund_updated',
    'in_app',
    'Refund request ' || p_decision || ': ' || v_req.booking_reference,
    trim(p_resolution_notes),
    '/account/support',
    jsonb_build_object('refund_request_id', v_req.id, 'status', p_decision),
    'sent'
  );

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_req.owner_id,
    'refund_updated',
    'in_app',
    'Refund request ' || p_decision || ': ' || v_req.booking_reference,
    'Administrator updated refund status to ' || p_decision || '. Note: ' || trim(p_resolution_notes),
    '/owner/disputes',
    jsonb_build_object('refund_request_id', v_req.id, 'status', p_decision),
    'sent'
  );

  return query select p_refund_request_id, p_decision;
end;
$$;

-- Update engine_mark_booking_no_show: apply explicit noShowCommissionRule
create or replace function public.engine_mark_booking_no_show(
  p_actor_id uuid,
  p_actor_role public.user_role,
  p_booking_id uuid,
  p_reason text default null
)
returns table (
  booking_id uuid,
  booking_reference text,
  status public.booking_status,
  customer_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
  v_clean_reason text;
  v_policy jsonb;
  v_no_show_rule text;
  v_reversal_id uuid := null;
begin
  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status, b.slot_start, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if p_actor_role <> 'admin' and v_booking.owner_id <> p_actor_id then
    raise exception 'You can only mark no-show for your own turfs' using errcode = '42501';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be marked as no-show (current: %)', v_booking.status
      using errcode = '22023';
  end if;

  if v_booking.slot_start > now() then
    raise exception 'Cannot mark no-show before the scheduled match start time'
      using errcode = '22023';
  end if;

  v_clean_reason := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Customer did not arrive for confirmed session');

  update public.bookings
  set status = 'no_show'
  where id = v_booking.id;

  v_policy := private.get_commission_accounting_policy();
  v_no_show_rule := coalesce(v_policy ->> 'noShowCommissionRule', 'keep_accrual');

  if v_no_show_rule = 'reverse_accrual' then
    v_reversal_id := private.reverse_booking_commission(
      v_booking.id,
      p_actor_id,
      'no_show_reversed',
      format('reversal:no_show:%s', v_booking.id),
      format('Commission reversed per platform no-show policy for booking %s', v_booking.booking_reference),
      null,
      1.0
    );
  end if;

  insert into public.booking_status_history (
    booking_id, from_status, to_status, changed_by, reason, metadata
  ) values (
    v_booking.id, v_booking.status, 'no_show', p_actor_id, v_clean_reason,
    jsonb_build_object(
      'no_show_commission_rule', v_no_show_rule,
      'commission_reversal_ledger_id', v_reversal_id
    )
  );

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_booking.customer_id,
    'booking.no_show',
    'in_app',
    'Booking Marked No-Show',
    format('Booking %s at %s was marked as no-show (%s). Contact support if this is in error.', v_booking.booking_reference, v_booking.turf_name, v_clean_reason),
    '/account/bookings',
    'sent'
  );

  return query select v_booking.id, v_booking.booking_reference, 'no_show'::public.booking_status, v_booking.customer_id;
end;
$$;

-- Upgrade engine_owner_submit_commission_payment with idempotency key & duplicate TrxID protection
drop function if exists public.engine_owner_submit_commission_payment(
  uuid, numeric, public.payment_method, text, uuid, text
);

create or replace function public.engine_owner_submit_commission_payment(
  p_owner_id uuid,
  p_amount_bdt numeric(12,2),
  p_payment_method public.payment_method,
  p_transaction_reference text,
  p_statement_id uuid default null,
  p_notes text default null,
  p_idempotency_key text default null
)
returns table (
  commission_payment_id uuid,
  status text,
  was_idempotent_replay boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_clean_ref text;
  v_clean_idem text;
  v_norm_ref text;
  v_existing record;
  v_new_id uuid;
  v_owner_name text;
begin
  v_clean_idem := nullif(trim(coalesce(p_idempotency_key, '')), '');

  if v_clean_idem is not null then
    select cp.id, cp.owner_id, cp.status into v_existing
    from public.commission_payments cp
    where cp.idempotency_key = v_clean_idem;

    if v_existing.id is not null then
      if v_existing.owner_id <> p_owner_id then
        raise exception 'Settlement idempotency key belongs to another owner account'
          using errcode = '42501';
      end if;
      return query select v_existing.id, v_existing.status, true;
      return;
    end if;
  end if;

  if p_amount_bdt <= 0 then
    raise exception 'Settlement amount must be greater than zero' using errcode = '22023';
  end if;

  v_clean_ref := nullif(trim(coalesce(p_transaction_reference, '')), '');
  if v_clean_ref is null or length(v_clean_ref) < 3 then
    raise exception 'Provide a valid settlement transaction reference (min 3 chars)'
      using errcode = '22023';
  end if;

  v_norm_ref := upper(regexp_replace(v_clean_ref, '\s+', '', 'g'));

  if exists (
    select 1 from public.commission_payments cp
    where cp.owner_id = p_owner_id
      and cp.payment_method = p_payment_method
      and cp.normalized_tx_ref = v_norm_ref
      and cp.status in ('submitted', 'confirmed')
  ) then
    raise exception 'A settlement with transaction reference % has already been submitted or confirmed', v_clean_ref
      using errcode = '23505';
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
    idempotency_key,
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
    v_clean_idem,
    now(),
    'submitted',
    p_owner_id,
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_new_id;

  select coalesce(op.business_name, u.full_name, 'Turf Owner') into v_owner_name
  from public.users u
  left join public.owner_profiles op on op.user_id = u.id
  where u.id = p_owner_id;

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, metadata, delivery_status)
  select
    u.id,
    'commission.settlement_submitted',
    'in_app',
    'New Commission Settlement Submitted',
    format('%s submitted a ৳%s commission settlement (%s, Ref: %s) for confirmation.', v_owner_name, p_amount_bdt, p_payment_method, v_clean_ref),
    '/admin/commissions',
    jsonb_build_object('commission_payment_id', v_new_id, 'owner_id', p_owner_id),
    'sent'
  from public.users u
  where u.role = 'admin' and u.status = 'active';

  return query select v_new_id, 'submitted'::text, false;
end;
$$;

-- Upgrade engine_admin_confirm_commission_payment with deterministic settlement idempotency key & FK link
create or replace function public.engine_admin_confirm_commission_payment(
  p_admin_id uuid,
  p_commission_payment_id uuid,
  p_decision text,
  p_notes text default null
)
returns table (
  commission_payment_id uuid,
  status text,
  ledger_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_pay record;
  v_stmt record;
  v_clean_notes text;
  v_ledger_id uuid := null;
  v_idem_key text;
  v_new_settled numeric(12,2);
  v_new_out numeric(12,2);
begin
  select cp.id, cp.owner_id, cp.statement_id, cp.amount_bdt, cp.payment_method,
         cp.transaction_reference, cp.status
    into v_pay
  from public.commission_payments cp
  where cp.id = p_commission_payment_id
  for update;

  if v_pay.id is null then
    raise exception 'Commission payment record not found' using errcode = 'P0002';
  end if;

  if v_pay.status <> 'submitted' then
    raise exception 'Commission payment has already been %', v_pay.status using errcode = '22023';
  end if;

  v_clean_notes := nullif(trim(coalesce(p_notes, '')), '');

  if p_decision = 'confirm' then
    update public.commission_payments
    set status = 'confirmed',
        confirmed_by = p_admin_id,
        confirmed_at = now(),
        notes = coalesce(v_clean_notes, notes)
    where id = v_pay.id;

    v_idem_key := format('settlement:confirm:%s', v_pay.id);

    insert into public.commission_ledger (
      booking_id,
      owner_id,
      statement_id,
      commission_payment_id,
      entry_type,
      eligible_booking_amount_bdt,
      commission_rate,
      commission_amount_bdt,
      reason,
      settlement_reference,
      idempotency_key,
      source_event,
      created_by
    ) values (
      null,
      v_pay.owner_id,
      v_pay.statement_id,
      v_pay.id,
      'settlement',
      0.00,
      0.00,
      -v_pay.amount_bdt,
      coalesce(v_clean_notes, format('Commission settlement confirmed (%s)', v_pay.payment_method)),
      v_pay.transaction_reference,
      v_idem_key,
      'settlement_confirmed',
      p_admin_id
    )
    on conflict (idempotency_key) where idempotency_key is not null do nothing
    returning id into v_ledger_id;

    if v_ledger_id is null then
      select cl.id into v_ledger_id
      from public.commission_ledger cl
      where cl.idempotency_key = v_idem_key
      limit 1;
    end if;

    if v_pay.statement_id is not null then
      select cs.id, cs.total_commission_bdt, cs.total_adjustments_bdt, cs.total_settled_bdt
        into v_stmt
      from public.commission_statements cs
      where cs.id = v_pay.statement_id
      for update;

      if v_stmt.id is not null then
        v_new_settled := v_stmt.total_settled_bdt + v_pay.amount_bdt;
        v_new_out := greatest(0, v_stmt.total_commission_bdt + v_stmt.total_adjustments_bdt - v_new_settled);
        update public.commission_statements
        set total_settled_bdt = v_new_settled,
            outstanding_bdt = v_new_out,
            status = case
              when v_new_out <= 0 then 'settled'
              else 'partially_paid'
            end
        where id = v_stmt.id;
      end if;
    end if;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_pay.owner_id,
      'commission.settlement_confirmed',
      'in_app',
      'Commission Settlement Confirmed',
      format('Your commission settlement of ৳%s (Ref: %s) has been confirmed.', v_pay.amount_bdt, coalesce(v_pay.transaction_reference, 'N/A')),
      '/owner/commissions',
      'sent'
    );

    return query select v_pay.id, 'confirmed'::text, v_ledger_id;
    return;
  elsif p_decision = 'reject' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Provide a rejection reason of at least 5 characters' using errcode = '22023';
    end if;

    update public.commission_payments
    set status = 'rejected',
        confirmed_by = p_admin_id,
        confirmed_at = now(),
        notes = v_clean_notes
    where id = v_pay.id;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_pay.owner_id,
      'commission.settlement_rejected',
      'in_app',
      'Commission Settlement Rejected',
      format('Your commission settlement of ৳%s was rejected: %s', v_pay.amount_bdt, v_clean_notes),
      '/owner/commissions',
      'sent'
    );

    return query select v_pay.id, 'rejected'::text, null::uuid;
    return;
  else
    raise exception 'Invalid settlement decision' using errcode = '22023';
  end if;
end;
$$;

-- New RPC: Reverse a confirmed settlement (append-only positive reversal referencing originating settlement)
create or replace function public.engine_admin_reverse_commission_payment(
  p_admin_id uuid,
  p_commission_payment_id uuid,
  p_reason text
)
returns table (
  commission_payment_id uuid,
  status text,
  ledger_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_pay record;
  v_stmt record;
  v_clean_reason text;
  v_idem_key text;
  v_ledger_id uuid;
  v_new_out numeric(12,2);
begin
  v_clean_reason := trim(coalesce(p_reason, ''));
  if length(v_clean_reason) < 5 then
    raise exception 'Provide a settlement reversal reason of at least 5 characters'
      using errcode = '22023';
  end if;

  select cp.id, cp.owner_id, cp.statement_id, cp.amount_bdt, cp.payment_method,
         cp.transaction_reference, cp.status
    into v_pay
  from public.commission_payments cp
  where cp.id = p_commission_payment_id
  for update;

  if v_pay.id is null then
    raise exception 'Commission payment record not found' using errcode = 'P0002';
  end if;

  if v_pay.status <> 'confirmed' then
    raise exception 'Only confirmed commission settlements can be reversed (current status: %)', v_pay.status
      using errcode = '22023';
  end if;

  update public.commission_payments
  set status = 'reversed',
      reversed_by = p_admin_id,
      reversed_at = now(),
      reversal_reason = v_clean_reason
  where id = v_pay.id;

  v_idem_key := format('settlement:reverse:%s', v_pay.id);

  insert into public.commission_ledger (
    booking_id,
    owner_id,
    statement_id,
    commission_payment_id,
    entry_type,
    eligible_booking_amount_bdt,
    commission_rate,
    commission_amount_bdt,
    reason,
    settlement_reference,
    idempotency_key,
    source_event,
    created_by
  ) values (
    null,
    v_pay.owner_id,
    v_pay.statement_id,
    v_pay.id,
    'reversal',
    0.00,
    0.00,
    v_pay.amount_bdt, -- positive entry restores outstanding commission balance
    format('Settlement reversed: %s', v_clean_reason),
    v_pay.transaction_reference,
    v_idem_key,
    'settlement_reversed',
    p_admin_id
  )
  on conflict (idempotency_key) where idempotency_key is not null do nothing
  returning id into v_ledger_id;

  if v_pay.statement_id is not null then
    select cs.id, cs.total_commission_bdt, cs.total_adjustments_bdt, cs.total_settled_bdt
      into v_stmt
    from public.commission_statements cs
    where cs.id = v_pay.statement_id
    for update;

    if v_stmt.id is not null then
      v_new_out := greatest(0, v_stmt.total_commission_bdt + (v_stmt.total_adjustments_bdt + v_pay.amount_bdt) - v_stmt.total_settled_bdt);
      update public.commission_statements
      set total_adjustments_bdt = v_stmt.total_adjustments_bdt + v_pay.amount_bdt,
          outstanding_bdt = v_new_out,
          status = case
            when v_new_out <= 0 then 'settled'
            when v_stmt.total_settled_bdt > 0 then 'partially_paid'
            else 'issued'
          end
      where id = v_stmt.id;
    end if;
  end if;

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_pay.owner_id,
    'commission.settlement_reversed',
    'in_app',
    'Commission Settlement Reversed',
    format('Settlement ৳%s (Ref: %s) was reversed by administrator: %s', v_pay.amount_bdt, coalesce(v_pay.transaction_reference, 'N/A'), v_clean_reason),
    '/owner/commissions',
    'sent'
  );

  return query select v_pay.id, 'reversed'::text, v_ledger_id;
end;
$$;

-- Upgrade engine_record_commission_adjustment with optional idempotency key
drop function if exists public.engine_record_commission_adjustment(
  uuid, uuid, public.commission_entry_type, numeric, text, uuid, uuid
);

create or replace function public.engine_record_commission_adjustment(
  p_admin_id uuid,
  p_owner_id uuid,
  p_entry_type public.commission_entry_type,
  p_amount_bdt numeric(12,2),
  p_reason text,
  p_booking_id uuid default null,
  p_statement_id uuid default null,
  p_idempotency_key text default null
)
returns table (
  ledger_id uuid,
  owner_id uuid,
  entry_type public.commission_entry_type,
  commission_amount_bdt numeric(12,2),
  was_idempotent_replay boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_clean_reason text;
  v_clean_idem text;
  v_existing record;
  v_new_id uuid;
  v_stmt record;
  v_next_out numeric(12,2);
begin
  v_clean_idem := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_clean_idem is not null then
    select cl.id, cl.owner_id, cl.entry_type, cl.commission_amount_bdt into v_existing
    from public.commission_ledger cl
    where cl.idempotency_key = v_clean_idem;

    if v_existing.id is not null then
      return query select v_existing.id, v_existing.owner_id, v_existing.entry_type, v_existing.commission_amount_bdt, true;
      return;
    end if;
  end if;

  if p_entry_type not in ('adjustment', 'reversal') then
    raise exception 'Entry type must be adjustment or reversal' using errcode = '22023';
  end if;

  if p_amount_bdt = 0 then
    raise exception 'Adjustment or reversal amount cannot be zero' using errcode = '22023';
  end if;

  if p_entry_type = 'reversal' and p_amount_bdt > 0 then
    raise exception 'Manual booking reversal amount must be negative' using errcode = '22023';
  end if;

  v_clean_reason := trim(coalesce(p_reason, ''));
  if length(v_clean_reason) < 5 then
    raise exception 'Provide an audit reason of at least 5 characters' using errcode = '22023';
  end if;

  if not exists (select 1 from public.users u where u.id = p_owner_id and u.role = 'owner') then
    raise exception 'Referenced turf owner does not exist' using errcode = '23503';
  end if;

  insert into public.commission_ledger (
    booking_id,
    owner_id,
    statement_id,
    entry_type,
    eligible_booking_amount_bdt,
    commission_rate,
    commission_amount_bdt,
    reason,
    idempotency_key,
    source_event,
    created_by
  ) values (
    p_booking_id,
    p_owner_id,
    p_statement_id,
    p_entry_type,
    0.00,
    0.00,
    p_amount_bdt,
    v_clean_reason,
    v_clean_idem,
    format('manual_%s', p_entry_type::text),
    p_admin_id
  )
  returning id into v_new_id;

  if p_statement_id is not null then
    select cs.id, cs.total_commission_bdt, cs.total_adjustments_bdt, cs.total_settled_bdt
      into v_stmt
    from public.commission_statements cs
    where cs.id = p_statement_id and cs.owner_id = p_owner_id
    for update;

    if v_stmt.id is not null then
      v_next_out := greatest(0, v_stmt.total_commission_bdt + (v_stmt.total_adjustments_bdt + p_amount_bdt) - v_stmt.total_settled_bdt);
      update public.commission_statements
      set total_adjustments_bdt = v_stmt.total_adjustments_bdt + p_amount_bdt,
          outstanding_bdt = v_next_out,
          status = case
            when v_next_out <= 0 then 'settled'
            when v_stmt.total_settled_bdt > 0 then 'partially_paid'
            else status
          end
      where id = v_stmt.id;
    end if;
  end if;

  return query select v_new_id, p_owner_id, p_entry_type, p_amount_bdt, false;
end;
$$;

-- Upgrade engine_commission_dashboard_summary with explicit server-side reconciliation verification
create or replace function public.engine_commission_dashboard_summary(
  p_owner_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dhaka_month text := to_char(now() at time zone 'Asia/Dhaka', 'YYYY-MM');
  v_totals jsonb;
  v_owners jsonb;
  v_policy jsonb := private.get_commission_accounting_policy();
begin
  with scoped_ledger as (
    select
      cl.owner_id,
      cl.entry_type,
      cl.eligible_booking_amount_bdt,
      cl.commission_amount_bdt,
      cl.created_at
    from public.commission_ledger cl
    where p_owner_id is null or cl.owner_id = p_owner_id
  ),
  agg as (
    select
      coalesce(round(sum(commission_amount_bdt) filter (where entry_type = 'accrual') * 100)::bigint, 0) as generated_paisa,
      coalesce(round(sum(commission_amount_bdt) filter (
        where entry_type = 'accrual'
          and to_char(created_at at time zone 'Asia/Dhaka', 'YYYY-MM') = v_dhaka_month
      ) * 100)::bigint, 0) as generated_month_paisa,
      coalesce(round(sum(commission_amount_bdt) filter (where entry_type in ('adjustment', 'reversal')) * 100)::bigint, 0) as adjustments_paisa,
      coalesce(round(sum(abs(commission_amount_bdt)) filter (where entry_type = 'settlement') * 100)::bigint, 0) as settled_paisa,
      coalesce(round(sum(commission_amount_bdt) * 100)::bigint, 0) as ledger_net_paisa
    from scoped_ledger
  )
  select jsonb_build_object(
    'totalGeneratedPaisa', generated_paisa,
    'generatedThisMonthPaisa', generated_month_paisa,
    'totalAdjustmentsPaisa', adjustments_paisa,
    'totalSettledPaisa', settled_paisa,
    'formulaNetPaisa', generated_paisa + adjustments_paisa - settled_paisa,
    'ledgerNetPaisa', ledger_net_paisa,
    'discrepancyPaisa', ledger_net_paisa - (generated_paisa + adjustments_paisa - settled_paisa),
    'reconciled', (ledger_net_paisa = (generated_paisa + adjustments_paisa - settled_paisa)),
    'netOutstandingPaisa', greatest(0, generated_paisa + adjustments_paisa - settled_paisa),
    'creditBalancePaisa', greatest(0, -(generated_paisa + adjustments_paisa - settled_paisa))
  ) into v_totals
  from agg;

  with per_owner as (
    select
      op.user_id as owner_id,
      coalesce(u.full_name, op.business_name) as owner_name,
      op.business_name,
      op.custom_commission_rate,
      op.custom_commission_effective_from,
      coalesce(round(sum(cl.eligible_booking_amount_bdt) filter (where cl.entry_type = 'accrual') * 100)::bigint, 0) as eligible_bookings_paisa,
      coalesce(round(sum(cl.commission_amount_bdt) filter (where cl.entry_type = 'accrual') * 100)::bigint, 0) as generated_paisa,
      coalesce(round(sum(cl.commission_amount_bdt) filter (where cl.entry_type in ('adjustment', 'reversal')) * 100)::bigint, 0) as adjustments_paisa,
      coalesce(round(sum(abs(cl.commission_amount_bdt)) filter (where cl.entry_type = 'settlement') * 100)::bigint, 0) as settled_paisa,
      coalesce(round(sum(cl.commission_amount_bdt) * 100)::bigint, 0) as ledger_net_paisa
    from public.owner_profiles op
    left join public.users u on u.id = op.user_id
    left join public.commission_ledger cl on cl.owner_id = op.user_id
    where p_owner_id is null or op.user_id = p_owner_id
    group by op.user_id, u.full_name, op.business_name, op.custom_commission_rate, op.custom_commission_effective_from
    order by op.business_name asc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'ownerId', owner_id,
    'ownerName', owner_name,
    'businessName', business_name,
    'customCommissionRate', custom_commission_rate,
    'customCommissionEffectiveFrom', custom_commission_effective_from,
    'eligibleBookingsPaisa', eligible_bookings_paisa,
    'generatedPaisa', generated_paisa,
    'adjustmentsPaisa', adjustments_paisa,
    'settledPaisa', settled_paisa,
    'outstandingPaisa', greatest(0, generated_paisa + adjustments_paisa - settled_paisa),
    'creditBalancePaisa', greatest(0, -(generated_paisa + adjustments_paisa - settled_paisa)),
    'reconciled', (ledger_net_paisa = (generated_paisa + adjustments_paisa - settled_paisa))
  )), '[]'::jsonb) into v_owners from per_owner;

  return jsonb_build_object(
    'totals', v_totals,
    'ownerSummaries', v_owners,
    'accountingPolicy', v_policy
  );
end;
$$;

-- ============================================================================
-- PART B (Finding #11): Owner KYC/KYB Verification, Private Vault & Turf Gate
-- ============================================================================

alter table public.owner_profiles
  add column if not exists nid_verified boolean not null default false,
  add column if not exists nid_verified_at timestamptz,
  add column if not exists phone_verified boolean not null default false,
  add column if not exists phone_verified_at timestamptz,
  add column if not exists business_doc_verified boolean not null default false,
  add column if not exists business_doc_verified_at timestamptz,
  add column if not exists venue_physically_verified boolean not null default false,
  add column if not exists venue_verified_at timestamptz,
  add column if not exists venue_verification_method text
    check (venue_verification_method is null or venue_verification_method in ('site_visit', 'live_video', 'geo_tagged_docs')),
  add column if not exists payout_account_verified boolean not null default false,
  add column if not exists payout_verified_at timestamptz,
  add column if not exists agreement_signed boolean not null default false,
  add column if not exists agreement_version text,
  add column if not exists agreement_signed_at timestamptz,
  add column if not exists agreement_signed_ip text,
  add column if not exists agreement_accepted_by uuid references public.users(id) on delete set null;

create index if not exists owner_profiles_agreement_accepted_by_idx
  on public.owner_profiles (agreement_accepted_by)
  where agreement_accepted_by is not null;

-- Backfill already-verified demo/existing owners so existing approved listings remain valid
update public.owner_profiles
set
  nid_verified = true,
  nid_verified_at = coalesce(verified_at, now()),
  phone_verified = true,
  phone_verified_at = coalesce(verified_at, now()),
  business_doc_verified = true,
  business_doc_verified_at = coalesce(verified_at, now()),
  venue_physically_verified = true,
  venue_verified_at = coalesce(verified_at, now()),
  venue_verification_method = coalesce(venue_verification_method, 'site_visit'),
  payout_account_verified = true,
  payout_verified_at = coalesce(verified_at, now()),
  agreement_signed = true,
  agreement_version = coalesce(agreement_version, '2026-v1'),
  agreement_signed_at = coalesce(verified_at, now())
where verification_status = 'verified'
  and agreement_signed = false;

-- Protect ALL new KYC/agreement columns from direct owner tampering
create or replace function private.guard_owner_profiles_privileged_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if new.verification_status is distinct from old.verification_status
      or new.verified_by is distinct from old.verified_by
      or new.verified_at is distinct from old.verified_at
      or new.verification_notes is distinct from old.verification_notes
      or new.custom_commission_rate is distinct from old.custom_commission_rate
      or new.custom_commission_effective_from is distinct from old.custom_commission_effective_from
      or new.invited_by is distinct from old.invited_by
      or new.invited_at is distinct from old.invited_at
      or new.nid_verified is distinct from old.nid_verified
      or new.nid_verified_at is distinct from old.nid_verified_at
      or new.phone_verified is distinct from old.phone_verified
      or new.phone_verified_at is distinct from old.phone_verified_at
      or new.business_doc_verified is distinct from old.business_doc_verified
      or new.business_doc_verified_at is distinct from old.business_doc_verified_at
      or new.venue_physically_verified is distinct from old.venue_physically_verified
      or new.venue_verified_at is distinct from old.venue_verified_at
      or new.venue_verification_method is distinct from old.venue_verification_method
      or new.payout_account_verified is distinct from old.payout_account_verified
      or new.payout_verified_at is distinct from old.payout_verified_at
      or new.agreement_signed is distinct from old.agreement_signed
      or new.agreement_version is distinct from old.agreement_version
      or new.agreement_signed_at is distinct from old.agreement_signed_at
      or new.agreement_signed_ip is distinct from old.agreement_signed_ip
      or new.agreement_accepted_by is distinct from old.agreement_accepted_by
    then
      raise exception 'Insufficient privileges to modify protected owner verification, agreement, or commission fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Private owner verification documents metadata table (files live in private owner-verification-docs bucket)
create table if not exists public.owner_verification_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  document_type text not null
    check (document_type in (
      'nid_front',
      'nid_back',
      'trade_license',
      'venue_ownership_or_lease',
      'payout_account_proof',
      'signed_agreement'
    )),
  storage_path text not null unique,
  file_sha256 text not null,
  mime_type text not null,
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 5242880),
  review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected')),
  review_notes text,
  uploaded_by uuid not null references public.users(id) on delete restrict,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists owner_verification_documents_owner_idx
  on public.owner_verification_documents (owner_id, created_at desc);
create index if not exists owner_verification_documents_uploaded_by_idx
  on public.owner_verification_documents (uploaded_by);
create index if not exists owner_verification_documents_reviewed_by_idx
  on public.owner_verification_documents (reviewed_by)
  where reviewed_by is not null;

drop trigger if exists owner_verification_documents_set_updated_at on public.owner_verification_documents;
create trigger owner_verification_documents_set_updated_at
  before update on public.owner_verification_documents
  for each row execute function private.set_updated_at();

alter table public.owner_verification_documents enable row level security;

drop policy if exists owner_verification_documents_select on public.owner_verification_documents;
create policy owner_verification_documents_select
  on public.owner_verification_documents for select
  to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_admin()));

-- Private storage bucket for owner KYC/KYB documents (ZERO client storage policies — server-only access)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'owner-verification-docs',
  'owner-verification-docs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

-- DB-level Publication Gate: a turf CANNOT be approved/published unless its owner is verified & agreement signed
create or replace function private.guard_turf_approval_requires_verified_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner record;
  v_policy jsonb;
  v_require_verified boolean := true;
  v_transitioning_to_live boolean := false;
begin
  if tg_op = 'INSERT' then
    v_transitioning_to_live := (new.approval_status = 'approved' or new.is_active = true);
  elsif tg_op = 'UPDATE' then
    v_transitioning_to_live := (
      (new.approval_status = 'approved' and old.approval_status is distinct from 'approved')
      or (new.is_active = true and old.is_active is distinct from true)
      or (new.owner_id is distinct from old.owner_id and (new.approval_status = 'approved' or new.is_active = true))
    );
  end if;

  if not v_transitioning_to_live then
    return new;
  end if;

  select ps.value into v_policy
  from public.platform_settings ps
  where ps.key = 'listing_approval_policy';

  if v_policy is not null and (v_policy ? 'requireVerifiedOwnerForPublication') then
    v_require_verified := coalesce((v_policy ->> 'requireVerifiedOwnerForPublication')::boolean, true);
  end if;

  if not v_require_verified then
    return new;
  end if;

  select op.verification_status, op.agreement_signed, op.business_name
    into v_owner
  from public.owner_profiles op
  where op.user_id = new.owner_id;

  if v_owner.verification_status is distinct from 'verified' then
    raise exception 'Turf listing cannot be approved or published until assigned owner (%) completes KYC verification (current status: %)',
      coalesce(v_owner.business_name, new.owner_id::text),
      coalesce(v_owner.verification_status, 'missing_profile')
      using errcode = '22023';
  end if;

  if not coalesce(v_owner.agreement_signed, false) then
    raise exception 'Turf listing cannot be approved or published until assigned owner (%) signs the Owner Platform & Commission Agreement',
      coalesce(v_owner.business_name, new.owner_id::text)
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists turfs_require_verified_owner_before_publish on public.turfs;
create trigger turfs_require_verified_owner_before_publish
  before insert or update on public.turfs
  for each row execute function private.guard_turf_approval_requires_verified_owner();

-- ============================================================================
-- PART C (Finding #12): Anti-Collusion & Off-Platform Bypass Monitoring
-- ============================================================================

create table if not exists public.collusion_signals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  turf_id uuid references public.turfs(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  blocked_period_id uuid references public.blocked_periods(id) on delete set null,
  customer_id uuid references public.users(id) on delete set null,
  signal_type text not null
    check (signal_type in (
      'reject_then_block',
      'cancel_then_block',
      'high_rejection_rate',
      'repeat_pair_cancellations',
      'off_platform_solicitation_report'
    )),
  severity text not null default 'medium' check (severity in ('medium', 'high')),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'reviewing', 'dismissed', 'actioned')),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists collusion_signals_owner_created_idx
  on public.collusion_signals (owner_id, created_at desc);
create index if not exists collusion_signals_status_created_idx
  on public.collusion_signals (status, created_at desc);
create index if not exists collusion_signals_turf_idx
  on public.collusion_signals (turf_id) where turf_id is not null;
create index if not exists collusion_signals_booking_idx
  on public.collusion_signals (booking_id) where booking_id is not null;
create index if not exists collusion_signals_blocked_period_idx
  on public.collusion_signals (blocked_period_id) where blocked_period_id is not null;
create index if not exists collusion_signals_customer_idx
  on public.collusion_signals (customer_id) where customer_id is not null;
create index if not exists collusion_signals_reviewed_by_idx
  on public.collusion_signals (reviewed_by) where reviewed_by is not null;

drop trigger if exists collusion_signals_set_updated_at on public.collusion_signals;
create trigger collusion_signals_set_updated_at
  before update on public.collusion_signals
  for each row execute function private.set_updated_at();

alter table public.collusion_signals enable row level security;

drop policy if exists collusion_signals_admin_select on public.collusion_signals;
create policy collusion_signals_admin_select
  on public.collusion_signals for select
  to authenticated
  using ((select private.is_admin()));

-- Automatically flag when an owner blocks a slot overlapping a recently rejected/cancelled booking (within 48h)
create or replace function private.detect_post_rejection_slot_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match record;
  v_turf_owner_id uuid;
  v_turf_name text;
  v_signal_type text;
  v_signal_id uuid;
begin
  select t.owner_id, t.name into v_turf_owner_id, v_turf_name
  from public.turfs t
  where t.id = new.turf_id;

  if v_turf_owner_id is null then
    return new;
  end if;

  for v_match in
    select b.id, b.booking_reference, b.customer_id, b.status, b.slot_start, b.slot_end, b.updated_at
    from public.bookings b
    where b.turf_id = new.turf_id
      and b.status in ('rejected', 'cancelled')
      and b.updated_at >= now() - interval '48 hours'
      and tstzrange(b.slot_start, b.slot_end, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
    order by b.updated_at desc
    limit 3
  loop
    v_signal_type := case
      when v_match.status = 'rejected' then 'reject_then_block'
      else 'cancel_then_block'
    end;

    insert into public.collusion_signals (
      owner_id,
      turf_id,
      booking_id,
      blocked_period_id,
      customer_id,
      signal_type,
      severity,
      details
    ) values (
      v_turf_owner_id,
      new.turf_id,
      v_match.id,
      new.id,
      v_match.customer_id,
      v_signal_type,
      'high',
      jsonb_build_object(
        'booking_reference', v_match.booking_reference,
        'prior_booking_status', v_match.status,
        'slot_start', v_match.slot_start,
        'slot_end', v_match.slot_end,
        'block_type', new.block_type,
        'block_reason', new.reason
      )
    )
    returning id into v_signal_id;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, metadata, delivery_status)
    select
      u.id,
      'integrity.collusion_signal',
      'in_app',
      'Potential Commission Bypass Signal Detected',
      format('Owner blocked %s slot overlapping recently %s booking %s. Review in Admin Analytics.', coalesce(v_turf_name, 'turf'), v_match.status, v_match.booking_reference),
      '/admin/analytics',
      jsonb_build_object('signal_id', v_signal_id, 'signal_type', v_signal_type, 'booking_id', v_match.id),
      'sent'
    from public.users u
    where u.role = 'admin' and u.status = 'active';
  end loop;

  return new;
end;
$$;

drop trigger if exists blocked_periods_detect_collusion on public.blocked_periods;
create trigger blocked_periods_detect_collusion
  after insert on public.blocked_periods
  for each row execute function private.detect_post_rejection_slot_block();

-- Structured dispute categories including off-platform solicitation reporting
alter table public.disputes
  add column if not exists category text not null default 'general'
    check (category in (
      'general',
      'payment_issue',
      'facility_issue',
      'no_show_dispute',
      'off_platform_solicitation',
      'cancellation_refund'
    ));

drop function if exists public.engine_open_dispute(uuid, uuid, text, text);

create or replace function public.engine_open_dispute(
  p_customer_id uuid,
  p_booking_id uuid,
  p_subject text,
  p_description text,
  p_category text default 'general'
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
  v_booking record;
  v_dispute public.disputes%rowtype;
  v_clean_category text;
begin
  if length(trim(coalesce(p_subject, ''))) < 5 or length(trim(coalesce(p_description, ''))) < 15 then
    raise exception 'Provide a clear dispute subject and detailed description'
      using errcode = '22023';
  end if;

  v_clean_category := coalesce(nullif(trim(coalesce(p_category, '')), ''), 'general');
  if v_clean_category not in (
    'general', 'payment_issue', 'facility_issue', 'no_show_dispute', 'off_platform_solicitation', 'cancellation_refund'
  ) then
    raise exception 'Invalid dispute category' using errcode = '22023';
  end if;

  select b.id, b.booking_reference, b.turf_id, b.customer_id, b.owner_id, b.status
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only open a dispute for your own booking' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.disputes d
    where d.booking_id = p_booking_id
      and d.status in ('open', 'under_review')
  ) then
    raise exception 'An active dispute already exists for this booking' using errcode = '23505';
  end if;

  insert into public.disputes (
    booking_id,
    raised_by,
    against_user_id,
    category,
    subject,
    description,
    status
  )
  values (
    p_booking_id,
    p_customer_id,
    v_booking.owner_id,
    v_clean_category,
    trim(p_subject),
    trim(p_description),
    'open'
  )
  returning * into v_dispute;

  if v_booking.status in ('payment_verification_pending', 'confirmed', 'cancellation_requested', 'completed') then
    update public.bookings
    set status = 'disputed'
    where id = p_booking_id;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason, metadata
    )
    values (
      p_booking_id,
      v_booking.status,
      'disputed',
      p_customer_id,
      'Customer opened dispute: ' || trim(p_subject),
      jsonb_build_object('category', v_clean_category, 'dispute_id', v_dispute.id)
    );
  end if;

  -- Escalate off-platform solicitation reports into collusion_signals
  if v_clean_category = 'off_platform_solicitation' then
    insert into public.collusion_signals (
      owner_id,
      turf_id,
      booking_id,
      customer_id,
      signal_type,
      severity,
      details
    ) values (
      v_booking.owner_id,
      v_booking.turf_id,
      p_booking_id,
      p_customer_id,
      'off_platform_solicitation_report',
      'high',
      jsonb_build_object(
        'dispute_id', v_dispute.id,
        'booking_reference', v_booking.booking_reference,
        'subject', trim(p_subject)
      )
    );
  end if;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_booking.owner_id,
    'dispute_opened',
    'in_app',
    'Dispute opened for ' || v_booking.booking_reference,
    'Subject: ' || trim(p_subject) || '. Please submit your response in the Owner Portal.',
    '/owner/disputes',
    jsonb_build_object('dispute_id', v_dispute.id, 'booking_id', p_booking_id, 'category', v_clean_category),
    'sent'
  );

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  select
    u.id,
    case when v_clean_category = 'off_platform_solicitation' then 'integrity.off_platform_report' else 'dispute_opened' end,
    'in_app',
    case when v_clean_category = 'off_platform_solicitation'
      then 'Off-Platform Bypass Report: ' || v_booking.booking_reference
      else 'New dispute: ' || v_booking.booking_reference
    end,
    trim(p_subject),
    '/admin/trust',
    jsonb_build_object('dispute_id', v_dispute.id, 'booking_id', p_booking_id, 'category', v_clean_category),
    'sent'
  from public.users u
  where u.role = 'admin' and u.status = 'active';

  return query select v_dispute.id, v_dispute.status;
end;
$$;

-- Owner performance & anti-collusion monitoring RPC (server-side DB aggregation)
create or replace function public.engine_admin_owner_integrity_report(
  p_days integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lookback interval := make_interval(days => greatest(1, least(365, coalesce(p_days, 30))));
  v_owners jsonb;
  v_recent_signals jsonb;
begin
  with window_bookings as (
    select
      b.owner_id,
      b.customer_id,
      b.status
    from public.bookings b
    where b.created_at >= now() - v_lookback
  ),
  repeat_pairs as (
    select
      wb.owner_id,
      count(*)::integer as repeat_cancelled_pairs
    from (
      select owner_id, customer_id
      from window_bookings
      where status in ('cancelled', 'rejected')
      group by owner_id, customer_id
      having count(*) >= 2
    ) wb
    group by wb.owner_id
  ),
  signal_counts as (
    select
      cs.owner_id,
      count(*) filter (where cs.signal_type = 'reject_then_block')::integer as reject_then_block_count,
      count(*) filter (where cs.signal_type = 'cancel_then_block')::integer as cancel_then_block_count,
      count(*) filter (where cs.signal_type = 'off_platform_solicitation_report')::integer as off_platform_reports,
      count(*) filter (where cs.status in ('open', 'reviewing'))::integer as open_signals_count
    from public.collusion_signals cs
    where cs.created_at >= now() - v_lookback
    group by cs.owner_id
  ),
  owner_stats as (
    select
      op.user_id as owner_id,
      op.business_name,
      coalesce(u.full_name, op.business_name) as owner_name,
      op.verification_status,
      op.agreement_signed,
      count(wb.status)::integer as total_requests,
      count(*) filter (where wb.status in ('confirmed', 'completed'))::integer as confirmed_or_completed,
      count(*) filter (where wb.status = 'rejected')::integer as rejected_count,
      count(*) filter (where wb.status = 'cancelled')::integer as cancelled_count,
      count(*) filter (where wb.status = 'no_show')::integer as no_show_count,
      coalesce(sc.reject_then_block_count, 0) as reject_then_block_count,
      coalesce(sc.cancel_then_block_count, 0) as cancel_then_block_count,
      coalesce(sc.off_platform_reports, 0) as off_platform_reports,
      coalesce(sc.open_signals_count, 0) as open_signals_count,
      coalesce(rp.repeat_cancelled_pairs, 0) as repeat_cancelled_pairs
    from public.owner_profiles op
    left join public.users u on u.id = op.user_id
    left join window_bookings wb on wb.owner_id = op.user_id
    left join signal_counts sc on sc.owner_id = op.user_id
    left join repeat_pairs rp on rp.owner_id = op.user_id
    group by
      op.user_id, op.business_name, u.full_name, op.verification_status, op.agreement_signed,
      sc.reject_then_block_count, sc.cancel_then_block_count, sc.off_platform_reports,
      sc.open_signals_count, rp.repeat_cancelled_pairs
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'ownerId', owner_id,
    'businessName', business_name,
    'ownerName', owner_name,
    'verificationStatus', verification_status,
    'agreementSigned', agreement_signed,
    'totalRequests', total_requests,
    'confirmedOrCompleted', confirmed_or_completed,
    'rejectedCount', rejected_count,
    'cancelledCount', cancelled_count,
    'noShowCount', no_show_count,
    'rejectionRatePct', case when total_requests > 0 then round((rejected_count::numeric / total_requests::numeric) * 100, 1) else 0 end,
    'cancellationRatePct', case when total_requests > 0 then round((cancelled_count::numeric / total_requests::numeric) * 100, 1) else 0 end,
    'rejectThenBlockCount', reject_then_block_count,
    'cancelThenBlockCount', cancel_then_block_count,
    'offPlatformReports', off_platform_reports,
    'openSignalsCount', open_signals_count,
    'repeatCancelledPairs', repeat_cancelled_pairs,
    'riskLevel', case
      when reject_then_block_count > 0 or cancel_then_block_count > 0 or off_platform_reports > 0 then 'high'
      when (total_requests >= 5 and (rejected_count::numeric / total_requests::numeric) >= 0.40) or repeat_cancelled_pairs > 0 then 'watch'
      else 'normal'
    end
  ) order by open_signals_count desc, reject_then_block_count desc, rejected_count desc), '[]'::jsonb)
  into v_owners
  from owner_stats;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', cs.id,
    'ownerId', cs.owner_id,
    'businessName', coalesce(op.business_name, 'Owner'),
    'turfName', coalesce(t.name, null),
    'signalType', cs.signal_type,
    'severity', cs.severity,
    'status', cs.status,
    'details', cs.details,
    'createdAt', cs.created_at
  ) order by cs.created_at desc), '[]'::jsonb)
  into v_recent_signals
  from (
    select * from public.collusion_signals
    where created_at >= now() - v_lookback
    order by created_at desc
    limit 50
  ) cs
  left join public.owner_profiles op on op.user_id = cs.owner_id
  left join public.turfs t on t.id = cs.turf_id;

  return jsonb_build_object(
    'lookbackDays', greatest(1, least(365, coalesce(p_days, 30))),
    'owners', v_owners,
    'recentSignals', v_recent_signals
  );
end;
$$;

-- ============================================================================
-- PART D (Finding #10): Backup, Financial Archival & DR Drill Verification
-- ============================================================================

create table if not exists public.dr_verification_logs (
  id uuid primary key default gen_random_uuid(),
  record_type text not null check (record_type in ('financial_export_snapshot', 'restore_drill', 'backup_health_check')),
  storage_path text,
  sha256_checksum text,
  row_counts jsonb not null default '{}'::jsonb,
  measured_rpo_minutes integer check (measured_rpo_minutes is null or measured_rpo_minutes >= 0),
  measured_rto_minutes integer check (measured_rto_minutes is null or measured_rto_minutes >= 0),
  target_rpo_minutes integer not null default 15,
  target_rto_minutes integer not null default 240,
  restored_to_target text,
  financial_reconciliation_verified boolean not null default false,
  storage_recovery_verified boolean not null default false,
  passed boolean not null default false,
  conducted_by uuid references public.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists dr_verification_logs_type_created_idx
  on public.dr_verification_logs (record_type, created_at desc);
create index if not exists dr_verification_logs_conducted_by_idx
  on public.dr_verification_logs (conducted_by)
  where conducted_by is not null;

drop trigger if exists dr_verification_logs_immutable on public.dr_verification_logs;
create trigger dr_verification_logs_immutable
  before update or delete on public.dr_verification_logs
  for each row execute function private.prevent_ledger_mutation();

alter table public.dr_verification_logs enable row level security;

drop policy if exists dr_verification_logs_admin_select on public.dr_verification_logs;
create policy dr_verification_logs_admin_select
  on public.dr_verification_logs for select
  to authenticated
  using ((select private.is_admin()));

-- Private storage bucket for checksummed daily financial archive exports (ZERO direct client access)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'financial-archives',
  'financial-archives',
  false,
  52428800,
  array['application/json']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = array['application/json'];

-- ============================================================================
-- PART E: Strict Least-Privilege Table & Function Grants
-- ============================================================================

revoke all on table public.owner_verification_documents from public, anon, authenticated;
revoke all on table public.collusion_signals from public, anon, authenticated;
revoke all on table public.dr_verification_logs from public, anon, authenticated;

grant select on table public.owner_verification_documents to authenticated;
grant select on table public.collusion_signals to authenticated;
grant select on table public.dr_verification_logs to authenticated;

revoke all on function private.get_commission_accounting_policy() from public, anon, authenticated;
revoke all on function private.accrue_booking_commission(uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.reverse_booking_commission(uuid, uuid, text, text, text, uuid, numeric) from public, anon, authenticated;
revoke all on function private.guard_turf_approval_requires_verified_owner() from public, anon, authenticated;
revoke all on function private.detect_post_rejection_slot_block() from public, anon, authenticated;

revoke all on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_mark_booking_completed(uuid, public.user_role, uuid) from public, anon, authenticated;
revoke all on function public.engine_decide_cancellation(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_admin_decide_refund_request(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_mark_booking_no_show(uuid, public.user_role, uuid, text) from public, anon, authenticated;
revoke all on function public.engine_owner_submit_commission_payment(uuid, numeric, public.payment_method, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_admin_confirm_commission_payment(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_admin_reverse_commission_payment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.engine_record_commission_adjustment(uuid, uuid, public.commission_entry_type, numeric, text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.engine_commission_dashboard_summary(uuid) from public, anon, authenticated;
revoke all on function public.engine_open_dispute(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.engine_admin_owner_integrity_report(integer) from public, anon, authenticated;

grant execute on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_mark_booking_completed(uuid, public.user_role, uuid) to service_role;
grant execute on function public.engine_decide_cancellation(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_admin_decide_refund_request(uuid, uuid, text, text) to service_role;
grant execute on function public.engine_mark_booking_no_show(uuid, public.user_role, uuid, text) to service_role;
grant execute on function public.engine_owner_submit_commission_payment(uuid, numeric, public.payment_method, text, uuid, text, text) to service_role;
grant execute on function public.engine_admin_confirm_commission_payment(uuid, uuid, text, text) to service_role;
grant execute on function public.engine_admin_reverse_commission_payment(uuid, uuid, text) to service_role;
grant execute on function public.engine_record_commission_adjustment(uuid, uuid, public.commission_entry_type, numeric, text, uuid, uuid, text) to service_role;
grant execute on function public.engine_commission_dashboard_summary(uuid) to service_role;
grant execute on function public.engine_open_dispute(uuid, uuid, text, text, text) to service_role;
grant execute on function public.engine_admin_owner_integrity_report(integer) to service_role;
