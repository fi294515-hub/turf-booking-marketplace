-- ============================================================================
-- Migration 0007: Replace public SECURITY DEFINER RPC with RLS-protected
-- non-PII `public.turf_busy_slots` projection table kept in sync transactionally.
-- Achieves zero Supabase Security Advisor warnings while serving live slot
-- availability accurately without service-role credentials.
-- ============================================================================

drop function if exists public.get_turf_busy_windows(uuid, timestamptz, timestamptz);

create table public.turf_busy_slots (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  source_type text not null check (source_type in ('booked', 'blocked')),
  source_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint turf_busy_slots_source_unique unique (source_type, source_id),
  constraint turf_busy_slots_valid_window check (ends_at > starts_at)
);

create index turf_busy_slots_turf_window_idx
  on public.turf_busy_slots (turf_id, starts_at, ends_at);

alter table public.turf_busy_slots enable row level security;

create policy "turf_busy_slots_select_public_approved"
  on public.turf_busy_slots for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.turfs t
      where t.id = turf_busy_slots.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create or replace function private.sync_booking_busy_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    insert into public.turf_busy_slots (turf_id, source_type, source_id, starts_at, ends_at)
    values (new.turf_id, 'booked', new.id, new.slot_start, new.slot_end)
    on conflict (source_type, source_id) do update
      set turf_id = excluded.turf_id,
          starts_at = excluded.starts_at,
          ends_at = excluded.ends_at;
  else
    delete from public.turf_busy_slots
    where source_type = 'booked' and source_id = new.id;
  end if;

  return new;
end;
$$;

create or replace function private.sync_blocked_period_busy_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.turf_busy_slots
    where source_type = 'blocked' and source_id = old.id;
    return old;
  end if;

  insert into public.turf_busy_slots (turf_id, source_type, source_id, starts_at, ends_at)
  values (new.turf_id, 'blocked', new.id, new.starts_at, new.ends_at)
  on conflict (source_type, source_id) do update
    set turf_id = excluded.turf_id,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at;

  return new;
end;
$$;

revoke all on function private.sync_booking_busy_slot() from public, anon, authenticated;
revoke all on function private.sync_blocked_period_busy_slot() from public, anon, authenticated;

create trigger bookings_sync_busy_slot
  after insert or update of turf_id, status, slot_start, slot_end or delete on public.bookings
  for each row execute function private.sync_booking_busy_slot();

create trigger blocked_periods_sync_busy_slot
  after insert or update of turf_id, starts_at, ends_at or delete on public.blocked_periods
  for each row execute function private.sync_blocked_period_busy_slot();
