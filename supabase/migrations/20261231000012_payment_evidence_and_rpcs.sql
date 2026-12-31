-- ============================================================================
-- Migration 0012: Private `payment-evidence` Bucket & Transactional Direct
-- Customer Payment + Owner Verification RPCs (Phase 7)
-- ============================================================================

-- 1. Private storage bucket for customer payment screenshots (NEVER public)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-evidence',
  'payment-evidence',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_access_booking_evidence_path(p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text;
  v_booking_id uuid;
begin
  if private.is_admin() then
    return true;
  end if;

  v_folder := split_part(coalesce(p_object_name, ''), '/', 1);
  if v_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  v_booking_id := v_folder::uuid;

  return exists (
    select 1
    from public.bookings b
    where b.id = v_booking_id
      and (b.customer_id = (select auth.uid()) or b.owner_id = (select auth.uid()))
  );
end;
$$;

revoke all on function private.can_access_booking_evidence_path(text) from public, anon, authenticated;
grant execute on function private.can_access_booking_evidence_path(text) to authenticated;

drop policy if exists "payment_evidence_scoped_select" on storage.objects;
create policy "payment_evidence_scoped_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'payment-evidence'
    and (select private.can_access_booking_evidence_path(name))
  );

drop policy if exists "payment_evidence_scoped_insert" on storage.objects;
create policy "payment_evidence_scoped_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'payment-evidence'
    and (select private.can_access_booking_evidence_path(name))
  );

-- Prevent duplicate commission accrual for the same booking
create unique index if not exists commission_ledger_unique_booking_accrual_idx
  on public.commission_ledger (booking_id)
  where entry_type = 'accrual' and booking_id is not null;

-- 2. Customer direct payment submission RPC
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
  perform public.engine_expire_overdue_bookings();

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

    -- Cash is NEVER automatically marked paid; status stays cash_pending until owner marks cash_received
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

    -- Screenshot/reference is supporting evidence only — NEVER automatically verified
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

-- 3. Owner / Admin payment verification, rejection, evidence request & cash receipt RPC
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

    if v_payment.status in ('verified', 'cash_received', 'refunded') then
      raise exception 'This payment record has already been verified or finalized'
        using errcode = '22023';
    end if;

    if v_booking.status in ('cancelled', 'expired', 'rejected') then
      raise exception 'Cannot verify payment for a % booking', v_booking.status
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

    -- Resolve applicable commission rate (owner custom rate if effective, else global setting)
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

    -- Preserve previously snapshotted rate if booking already had one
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

    -- Append immutable commission accrual entry (idempotent via unique partial index)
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

    if v_payment.status in ('verified', 'cash_received', 'refunded') then
      raise exception 'Verified or finalized payments cannot be rejected'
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

    -- Return booking to accepted_awaiting_payment with a fresh resubmission window
    update public.bookings
    set status = 'accepted_awaiting_payment',
        payment_status = 'rejected',
        payment_deadline_at = now() + make_interval(mins => v_pay_minutes)
    where id = v_booking.id;

    if v_booking.status <> 'accepted_awaiting_payment' then
      insert into public.booking_status_history (
        booking_id, from_status, to_status, changed_by, reason
      ) values (
        v_booking.id, v_booking.status, 'accepted_awaiting_payment', p_actor_id,
        format('Payment proof rejected: %s', v_clean_notes)
      );
    end if;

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

    if v_payment.status in ('verified', 'cash_received', 'refunded') then
      raise exception 'Cannot request evidence on a finalized payment' using errcode = '22023';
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

revoke all on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;

grant execute on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text) to service_role;
grant execute on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) to service_role;
