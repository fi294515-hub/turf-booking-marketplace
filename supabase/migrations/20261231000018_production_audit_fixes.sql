-- Migration 0018: Production Audit Fixes
-- 1. Distributed serverless rate limiting (private.rate_limit_counters + engine_check_rate_limit)
-- 2. SQL-native Admin Analytics aggregation RPC (eliminates PostgREST 1,000-row cap)
-- 3. SQL-native Commission Dashboard aggregation RPC (eliminates PostgREST 1,000-row cap)
-- 4. Booking No-Show transition RPC (engine_mark_booking_no_show)
-- 5. Platform Announcements & Promotions tables with strict RLS and indexes

-- ============================================================================
-- 1. DISTRIBUTED RATE LIMITING (non-exposed private schema)
-- ============================================================================
create table if not exists private.rate_limit_counters (
  bucket_key text not null,
  window_start timestamptz not null,
  window_expires_at timestamptz not null,
  hit_count integer not null default 1,
  primary key (bucket_key, window_start)
);

create index if not exists rate_limit_counters_expires_idx
  on private.rate_limit_counters (window_expires_at);

create or replace function public.engine_check_rate_limit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_epoch bigint := floor(extract(epoch from v_now));
  v_window_start timestamptz := to_timestamp((v_epoch / greatest(1, p_window_seconds)) * greatest(1, p_window_seconds));
  v_window_end timestamptz := v_window_start + make_interval(secs => greatest(1, p_window_seconds));
  v_count integer;
begin
  -- Opportunistically prune stale windows (bounded cost)
  delete from private.rate_limit_counters
  where window_expires_at < v_now - interval '5 minutes';

  insert into private.rate_limit_counters (bucket_key, window_start, window_expires_at, hit_count)
  values (p_bucket_key, v_window_start, v_window_end, 1)
  on conflict (bucket_key, window_start)
  do update set hit_count = private.rate_limit_counters.hit_count + 1
  returning hit_count into v_count;

  if v_count > p_limit then
    return query select
      false,
      0,
      greatest(1, ceil(extract(epoch from (v_window_end - v_now)))::integer);
  else
    return query select
      true,
      greatest(0, p_limit - v_count),
      0;
  end if;
end;
$$;

revoke all on function public.engine_check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.engine_check_rate_limit(text, integer, integer) to service_role;

-- ============================================================================
-- 2. SQL-NATIVE ADMIN ANALYTICS AGGREGATION RPC (NO 1,000-ROW CAP)
-- ============================================================================
create or replace function public.engine_admin_analytics_summary(
  p_basis text,
  p_from_date date,
  p_to_date date,
  p_start_utc timestamptz,
  p_end_exclusive_utc timestamptz,
  p_today_dhaka_date date,
  p_today_start_utc timestamptz,
  p_today_end_exclusive_utc timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today_pulse jsonb;
  v_status_counts jsonb;
  v_financials jsonb;
  v_by_turf jsonb;
  v_by_owner jsonb;
  v_by_area jsonb;
  v_peak_hours jsonb;
  v_daily_trend jsonb;
begin
  -- 1. Today's Live Dhaka Pulse (strict separation of creation vs session vs verification vs completion)
  select jsonb_build_object(
    'todayDhakaDate', to_char(p_today_dhaka_date, 'YYYY-MM-DD'),
    'bookingsCreatedToday', coalesce((
      select count(*)::integer from public.bookings b
      where b.created_at >= p_today_start_utc and b.created_at < p_today_end_exclusive_utc
    ), 0),
    'confirmedCreatedToday', coalesce((
      select count(*)::integer from public.bookings b
      where b.created_at >= p_today_start_utc and b.created_at < p_today_end_exclusive_utc
        and b.status in ('confirmed', 'completed')
    ), 0),
    'sessionsScheduledToday', coalesce((
      select count(*)::integer from public.bookings b
      where b.session_date = p_today_dhaka_date
        and b.status in (
          'pending_owner_approval',
          'accepted_awaiting_payment',
          'payment_verification_pending',
          'confirmed',
          'completed',
          'cancellation_requested',
          'disputed'
        )
    ), 0),
    'confirmedSessionsToday', coalesce((
      select count(*)::integer from public.bookings b
      where b.session_date = p_today_dhaka_date
        and b.status in ('confirmed', 'completed')
    ), 0),
    'paymentsVerifiedTodayCount', coalesce((
      select count(*)::integer from public.customer_payments cp
      where cp.status in ('verified', 'cash_received')
        and cp.verified_at >= p_today_start_utc and cp.verified_at < p_today_end_exclusive_utc
    ), 0),
    'paymentsVerifiedTodayPaisa', coalesce((
      select round(sum(cp.amount_bdt) * 100)::bigint from public.customer_payments cp
      where cp.status in ('verified', 'cash_received')
        and cp.verified_at >= p_today_start_utc and cp.verified_at < p_today_end_exclusive_utc
    ), 0),
    'bookingsCompletedToday', coalesce((
      select count(*)::integer from public.bookings b
      where b.completed_at >= p_today_start_utc and b.completed_at < p_today_end_exclusive_utc
    ), 0),
    'commissionGeneratedTodayPaisa', coalesce((
      select round(sum(cl.commission_amount_bdt) * 100)::bigint from public.commission_ledger cl
      where cl.entry_type = 'accrual'
        and cl.created_at >= p_today_start_utc and cl.created_at < p_today_end_exclusive_utc
    ), 0)
  ) into v_today_pulse;

  -- 2. Range-scoped CTE aggregations
  with scoped_bookings as (
    select
      b.id,
      b.turf_id,
      b.owner_id,
      b.session_date,
      b.slot_start,
      b.status,
      b.price_snapshot_bdt,
      b.created_at,
      b.payment_verified_at,
      b.completed_at
    from public.bookings b
    where case p_basis
      when 'session_date' then b.session_date >= p_from_date and b.session_date <= p_to_date
      when 'payment_verified_at' then b.payment_verified_at is not null and b.payment_verified_at >= p_start_utc and b.payment_verified_at < p_end_exclusive_utc
      when 'completed_at' then b.completed_at is not null and b.completed_at >= p_start_utc and b.completed_at < p_end_exclusive_utc
      else b.created_at >= p_start_utc and b.created_at < p_end_exclusive_utc
    end
  )
  select
    jsonb_build_object(
      'totalBookings', count(*)::integer,
      'pendingOwnerApproval', count(*) filter (where status = 'pending_owner_approval')::integer,
      'acceptedAwaitingPayment', count(*) filter (where status = 'accepted_awaiting_payment')::integer,
      'paymentVerificationPending', count(*) filter (where status = 'payment_verification_pending')::integer,
      'confirmed', count(*) filter (where status = 'confirmed')::integer,
      'completed', count(*) filter (where status = 'completed')::integer,
      'rejected', count(*) filter (where status = 'rejected')::integer,
      'expired', count(*) filter (where status = 'expired')::integer,
      'cancellationRequested', count(*) filter (where status = 'cancellation_requested')::integer,
      'cancelled', count(*) filter (where status = 'cancelled')::integer,
      'disputed', count(*) filter (where status = 'disputed')::integer,
      'noShow', count(*) filter (where status = 'no_show')::integer
    ),
    jsonb_build_object(
      'totalBookingRequestsValuePaisa', coalesce(round(sum(price_snapshot_bdt) * 100)::bigint, 0),
      'confirmedBookingValuePaisa', coalesce(round(sum(price_snapshot_bdt) filter (where status in ('confirmed', 'completed')) * 100)::bigint, 0),
      'verifiedPaymentsCount', coalesce((
        select count(*)::integer from public.customer_payments cp
        where cp.status in ('verified', 'cash_received')
          and cp.verified_at is not null and cp.verified_at >= p_start_utc and cp.verified_at < p_end_exclusive_utc
      ), 0),
      'verifiedPaymentsPaisa', coalesce((
        select round(sum(cp.amount_bdt) * 100)::bigint from public.customer_payments cp
        where cp.status in ('verified', 'cash_received')
          and cp.verified_at is not null and cp.verified_at >= p_start_utc and cp.verified_at < p_end_exclusive_utc
      ), 0),
      'unverifiedPaymentsCount', coalesce((
        select count(*)::integer from public.customer_payments cp
        where cp.status in ('verification_pending', 'evidence_submitted', 'cash_pending')
          and cp.created_at >= p_start_utc and cp.created_at < p_end_exclusive_utc
      ), 0),
      'unverifiedPaymentsPaisa', coalesce((
        select round(sum(cp.amount_bdt) * 100)::bigint from public.customer_payments cp
        where cp.status in ('verification_pending', 'evidence_submitted', 'cash_pending')
          and cp.created_at >= p_start_utc and cp.created_at < p_end_exclusive_utc
      ), 0),
      'rejectedPaymentsCount', coalesce((
        select count(*)::integer from public.customer_payments cp
        where cp.status = 'rejected'
          and cp.created_at >= p_start_utc and cp.created_at < p_end_exclusive_utc
      ), 0),
      'commissionGeneratedPaisa', coalesce((
        select round(sum(cl.commission_amount_bdt) * 100)::bigint from public.commission_ledger cl
        where cl.entry_type = 'accrual'
          and cl.created_at >= p_start_utc and cl.created_at < p_end_exclusive_utc
      ), 0),
      'commissionAdjustmentsPaisa', coalesce((
        select round(sum(cl.commission_amount_bdt) * 100)::bigint from public.commission_ledger cl
        where cl.entry_type in ('adjustment', 'reversal')
          and cl.created_at >= p_start_utc and cl.created_at < p_end_exclusive_utc
      ), 0),
      'commissionSettledPaisa', coalesce((
        select round(sum(abs(cl.commission_amount_bdt)) * 100)::bigint from public.commission_ledger cl
        where cl.entry_type = 'settlement'
          and cl.created_at >= p_start_utc and cl.created_at < p_end_exclusive_utc
      ), 0)
    )
  into v_status_counts, v_financials
  from scoped_bookings;

  -- By Turf
  with scoped_bookings as (
    select b.turf_id, b.status, b.price_snapshot_bdt
    from public.bookings b
    where case p_basis
      when 'session_date' then b.session_date >= p_from_date and b.session_date <= p_to_date
      when 'payment_verified_at' then b.payment_verified_at is not null and b.payment_verified_at >= p_start_utc and b.payment_verified_at < p_end_exclusive_utc
      when 'completed_at' then b.completed_at is not null and b.completed_at >= p_start_utc and b.completed_at < p_end_exclusive_utc
      else b.created_at >= p_start_utc and b.created_at < p_end_exclusive_utc
    end
  ),
  agg as (
    select
      sb.turf_id,
      coalesce(t.name, 'Turf') as turf_name,
      coalesce(t.area, 'Unknown') as area,
      coalesce(t.city, 'Dhaka') as city,
      count(*)::integer as total_count,
      count(*) filter (where sb.status = 'confirmed')::integer as confirmed_count,
      count(*) filter (where sb.status = 'completed')::integer as completed_count,
      coalesce(round(sum(sb.price_snapshot_bdt) filter (where sb.status in ('confirmed', 'completed')) * 100)::bigint, 0) as confirmed_value_paisa
    from scoped_bookings sb
    left join public.turfs t on t.id = sb.turf_id
    group by sb.turf_id, t.name, t.area, t.city
    order by total_count desc, confirmed_value_paisa desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'turfId', turf_id,
    'turfName', turf_name,
    'area', area,
    'city', city,
    'totalCount', total_count,
    'confirmedCount', confirmed_count,
    'completedCount', completed_count,
    'confirmedValuePaisa', confirmed_value_paisa
  )), '[]'::jsonb) into v_by_turf from agg;

  -- By Owner
  with scoped_bookings as (
    select b.owner_id, b.status, b.price_snapshot_bdt
    from public.bookings b
    where case p_basis
      when 'session_date' then b.session_date >= p_from_date and b.session_date <= p_to_date
      when 'payment_verified_at' then b.payment_verified_at is not null and b.payment_verified_at >= p_start_utc and b.payment_verified_at < p_end_exclusive_utc
      when 'completed_at' then b.completed_at is not null and b.completed_at >= p_start_utc and b.completed_at < p_end_exclusive_utc
      else b.created_at >= p_start_utc and b.created_at < p_end_exclusive_utc
    end
  ),
  agg as (
    select
      sb.owner_id,
      coalesce(u.full_name, 'Owner') as owner_name,
      coalesce(op.business_name, u.full_name, 'Owner') as business_name,
      count(*)::integer as total_count,
      count(*) filter (where sb.status = 'confirmed')::integer as confirmed_count,
      count(*) filter (where sb.status = 'completed')::integer as completed_count,
      coalesce(round(sum(sb.price_snapshot_bdt) filter (where sb.status in ('confirmed', 'completed')) * 100)::bigint, 0) as confirmed_value_paisa
    from scoped_bookings sb
    left join public.users u on u.id = sb.owner_id
    left join public.owner_profiles op on op.user_id = sb.owner_id
    group by sb.owner_id, u.full_name, op.business_name
    order by total_count desc, confirmed_value_paisa desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'ownerId', owner_id,
    'ownerName', owner_name,
    'businessName', business_name,
    'totalCount', total_count,
    'confirmedCount', confirmed_count,
    'completedCount', completed_count,
    'confirmedValuePaisa', confirmed_value_paisa
  )), '[]'::jsonb) into v_by_owner from agg;

  -- By Area
  with scoped_bookings as (
    select b.turf_id, b.status, b.price_snapshot_bdt
    from public.bookings b
    where case p_basis
      when 'session_date' then b.session_date >= p_from_date and b.session_date <= p_to_date
      when 'payment_verified_at' then b.payment_verified_at is not null and b.payment_verified_at >= p_start_utc and b.payment_verified_at < p_end_exclusive_utc
      when 'completed_at' then b.completed_at is not null and b.completed_at >= p_start_utc and b.completed_at < p_end_exclusive_utc
      else b.created_at >= p_start_utc and b.created_at < p_end_exclusive_utc
    end
  ),
  agg as (
    select
      coalesce(t.area, 'Unknown') as area,
      coalesce(t.city, 'Dhaka') as city,
      count(*)::integer as total_count,
      count(*) filter (where sb.status in ('confirmed', 'completed'))::integer as confirmed_count,
      coalesce(round(sum(sb.price_snapshot_bdt) filter (where sb.status in ('confirmed', 'completed')) * 100)::bigint, 0) as confirmed_value_paisa
    from scoped_bookings sb
    left join public.turfs t on t.id = sb.turf_id
    group by t.area, t.city
    order by total_count desc, confirmed_value_paisa desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'area', area,
    'city', city,
    'totalCount', total_count,
    'confirmedCount', confirmed_count,
    'confirmedValuePaisa', confirmed_value_paisa
  )), '[]'::jsonb) into v_by_area from agg;

  -- Peak Hours (Asia/Dhaka hour of scheduled slot_start)
  with scoped_bookings as (
    select b.slot_start, b.status
    from public.bookings b
    where case p_basis
      when 'session_date' then b.session_date >= p_from_date and b.session_date <= p_to_date
      when 'payment_verified_at' then b.payment_verified_at is not null and b.payment_verified_at >= p_start_utc and b.payment_verified_at < p_end_exclusive_utc
      when 'completed_at' then b.completed_at is not null and b.completed_at >= p_start_utc and b.completed_at < p_end_exclusive_utc
      else b.created_at >= p_start_utc and b.created_at < p_end_exclusive_utc
    end
  ),
  hours as (
    select generate_series(0, 23) as hr
  ),
  agg as (
    select
      extract(hour from (sb.slot_start at time zone 'Asia/Dhaka'))::integer as hr,
      count(*)::integer as total_count,
      count(*) filter (where sb.status in ('confirmed', 'completed'))::integer as confirmed_count
    from scoped_bookings sb
    group by hr
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'hour', h.hr,
    'totalCount', coalesce(a.total_count, 0),
    'confirmedCount', coalesce(a.confirmed_count, 0)
  ) order by h.hr), '[]'::jsonb)
  into v_peak_hours
  from hours h
  left join agg a on a.hr = h.hr;

  -- Daily Trend
  with scoped_bookings as (
    select
      case p_basis
        when 'session_date' then b.session_date
        when 'payment_verified_at' then (b.payment_verified_at at time zone 'Asia/Dhaka')::date
        when 'completed_at' then (b.completed_at at time zone 'Asia/Dhaka')::date
        else (b.created_at at time zone 'Asia/Dhaka')::date
      end as bucket_date,
      b.status,
      b.price_snapshot_bdt
    from public.bookings b
    where case p_basis
      when 'session_date' then b.session_date >= p_from_date and b.session_date <= p_to_date
      when 'payment_verified_at' then b.payment_verified_at is not null and b.payment_verified_at >= p_start_utc and b.payment_verified_at < p_end_exclusive_utc
      when 'completed_at' then b.completed_at is not null and b.completed_at >= p_start_utc and b.completed_at < p_end_exclusive_utc
      else b.created_at >= p_start_utc and b.created_at < p_end_exclusive_utc
    end
  ),
  agg as (
    select
      bucket_date,
      count(*)::integer as total_count,
      count(*) filter (where status in ('confirmed', 'completed'))::integer as confirmed_count,
      coalesce(round(sum(price_snapshot_bdt) filter (where status in ('confirmed', 'completed')) * 100)::bigint, 0) as confirmed_value_paisa
    from scoped_bookings
    where bucket_date is not null
    group by bucket_date
    order by bucket_date asc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'date', to_char(bucket_date, 'YYYY-MM-DD'),
    'totalCount', total_count,
    'confirmedCount', confirmed_count,
    'confirmedValuePaisa', confirmed_value_paisa
  )), '[]'::jsonb) into v_daily_trend from agg;

  return jsonb_build_object(
    'todayPulse', v_today_pulse,
    'statusCounts', v_status_counts,
    'financials', v_financials,
    'byTurf', v_by_turf,
    'byOwner', v_by_owner,
    'byArea', v_by_area,
    'peakHours', v_peak_hours,
    'dailyTrend', v_daily_trend
  );
end;
$$;

revoke all on function public.engine_admin_analytics_summary(text, date, date, timestamptz, timestamptz, date, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.engine_admin_analytics_summary(text, date, date, timestamptz, timestamptz, date, timestamptz, timestamptz) to service_role;

-- ============================================================================
-- 3. SQL-NATIVE COMMISSION DASHBOARD AGGREGATION RPC (NO 1,000-ROW CAP)
-- ============================================================================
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
  )
  select jsonb_build_object(
    'totalGeneratedPaisa', coalesce(round(sum(commission_amount_bdt) filter (where entry_type = 'accrual') * 100)::bigint, 0),
    'generatedThisMonthPaisa', coalesce(round(sum(commission_amount_bdt) filter (
      where entry_type = 'accrual'
        and to_char(created_at at time zone 'Asia/Dhaka', 'YYYY-MM') = v_dhaka_month
    ) * 100)::bigint, 0),
    'totalAdjustmentsPaisa', coalesce(round(sum(commission_amount_bdt) filter (where entry_type in ('adjustment', 'reversal')) * 100)::bigint, 0),
    'totalSettledPaisa', coalesce(round(sum(abs(commission_amount_bdt)) filter (where entry_type = 'settlement') * 100)::bigint, 0),
    'netOutstandingPaisa', greatest(0, coalesce(round(sum(commission_amount_bdt) * 100)::bigint, 0))
  ) into v_totals
  from scoped_ledger;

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
      coalesce(round(sum(abs(cl.commission_amount_bdt)) filter (where cl.entry_type = 'settlement') * 100)::bigint, 0) as settled_paisa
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
    'outstandingPaisa', greatest(0, generated_paisa + adjustments_paisa - settled_paisa)
  )), '[]'::jsonb) into v_owners from per_owner;

  return jsonb_build_object(
    'totals', v_totals,
    'ownerSummaries', v_owners
  );
end;
$$;

revoke all on function public.engine_commission_dashboard_summary(uuid) from public, anon, authenticated;
grant execute on function public.engine_commission_dashboard_summary(uuid) to service_role;

-- ============================================================================
-- 4. BOOKING NO-SHOW TRANSITION RPC
-- ============================================================================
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

  insert into public.booking_status_history (
    booking_id, from_status, to_status, changed_by, reason
  ) values (
    v_booking.id, v_booking.status, 'no_show', p_actor_id, v_clean_reason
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

revoke all on function public.engine_mark_booking_no_show(uuid, public.user_role, uuid, text) from public, anon, authenticated;
grant execute on function public.engine_mark_booking_no_show(uuid, public.user_role, uuid, text) to service_role;

-- ============================================================================
-- 5. PLATFORM ANNOUNCEMENTS & PROMOTIONS (PRD 3.3)
-- ============================================================================
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  target_role text not null default 'all' check (target_role in ('all', 'customer', 'owner')),
  is_active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists announcements_active_idx
  on public.announcements (is_active, target_role, starts_at desc);
create index if not exists announcements_created_by_idx
  on public.announcements (created_by);

drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at
  before update on public.announcements
  for each row execute function private.set_updated_at();

alter table public.announcements enable row level security;

drop policy if exists announcements_select_active on public.announcements;
create policy announcements_select_active
  on public.announcements for select
  to anon, authenticated
  using (
    private.is_admin()
    or (
      is_active = true
      and starts_at <= now()
      and (ends_at is null or ends_at > now())
    )
  );

drop policy if exists announcements_admin_manage on public.announcements;
create policy announcements_admin_manage
  on public.announcements for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,
  discount_percent numeric(5,2) not null check (discount_percent > 0 and discount_percent <= 100),
  max_discount_bdt numeric(12,2) check (max_discount_bdt is null or max_discount_bdt >= 0),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  is_active boolean not null default true,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists promotions_active_idx
  on public.promotions (is_active, valid_from desc);
create index if not exists promotions_created_by_idx
  on public.promotions (created_by);

drop trigger if exists promotions_set_updated_at on public.promotions;
create trigger promotions_set_updated_at
  before update on public.promotions
  for each row execute function private.set_updated_at();

alter table public.promotions enable row level security;

drop policy if exists promotions_select_active on public.promotions;
create policy promotions_select_active
  on public.promotions for select
  to anon, authenticated
  using (
    private.is_admin()
    or (
      is_active = true
      and valid_from <= now()
      and (valid_until is null or valid_until > now())
    )
  );

drop policy if exists promotions_admin_manage on public.promotions;
create policy promotions_admin_manage
  on public.promotions for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());
