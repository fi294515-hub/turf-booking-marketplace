-- ============================================================================
-- Migration 0006: Privacy-Safe Public Turf Busy-Window RPC
-- Returns ONLY non-PII busy time windows ('booked' | 'blocked') for approved,
-- active turfs so live availability previews work accurately without exposing
-- customer/owner records or requiring service-role credentials.
-- ============================================================================

create or replace function public.get_turf_busy_windows(
  p_turf_id uuid,
  p_day_start timestamptz,
  p_day_end timestamptz
)
returns table (
  starts_at timestamptz,
  ends_at timestamptz,
  busy_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_day_end <= p_day_start or (p_day_end - p_day_start) > interval '48 hours' then
    raise exception 'Invalid availability window'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.turfs t
    where t.id = p_turf_id
      and t.approval_status = 'approved'
      and t.is_active = true
  ) then
    return;
  end if;

  return query
    select b.slot_start as starts_at, b.slot_end as ends_at, 'booked'::text as busy_reason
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
      and b.slot_start < p_day_end
      and b.slot_end > p_day_start
    union all
    select bp.starts_at, bp.ends_at, 'blocked'::text as busy_reason
    from public.blocked_periods bp
    where bp.turf_id = p_turf_id
      and bp.starts_at < p_day_end
      and bp.ends_at > p_day_start;
end;
$$;

revoke all on function public.get_turf_busy_windows(uuid, timestamptz, timestamptz) from public;
grant execute on function public.get_turf_busy_windows(uuid, timestamptz, timestamptz) to anon, authenticated;
