-- ============================================================================
-- Migration 0003: Bookings (Double-Booking Exclusion), Payments & Commissions
-- Tables 10–16
-- ============================================================================

-- 10. bookings
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_reference text not null unique,
  idempotency_key text unique,
  turf_id uuid not null references public.turfs(id) on delete restrict,
  owner_id uuid not null references public.users(id) on delete restrict,
  customer_id uuid not null references public.users(id) on delete restrict,
  -- Business date in Asia/Dhaka for separating session date vs creation date
  session_date date not null,
  slot_start timestamptz not null,
  slot_end timestamptz not null,
  slot_range tstzrange generated always as (tstzrange(slot_start, slot_end, '[)')) stored,
  status public.booking_status not null default 'pending_owner_approval',
  payment_status public.payment_status not null default 'not_submitted',
  -- Price & commission snapshots preserved immutably against later edits
  price_snapshot_bdt numeric(12,2) not null check (price_snapshot_bdt >= 0),
  commission_rate_snapshot numeric(5,2)
    check (commission_rate_snapshot is null or (commission_rate_snapshot >= 0 and commission_rate_snapshot <= 100)),
  commission_amount_bdt numeric(12,2)
    check (commission_amount_bdt is null or commission_amount_bdt >= 0),
  owner_payout_bdt numeric(12,2)
    check (owner_payout_bdt is null or owner_payout_bdt >= 0),
  owner_response_deadline_at timestamptz,
  payment_deadline_at timestamptz,
  accepted_at timestamptz,
  payment_verified_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  customer_notes text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_valid_slot_window check (slot_end > slot_start),
  -- MANDATORY database-level concurrency protection preventing overlapping active holds/bookings
  constraint bookings_no_overlapping_active_slots
    exclude using gist (
      turf_id with =,
      slot_range with &&
    )
    where (status in (
      'pending_owner_approval',
      'accepted_awaiting_payment',
      'payment_verification_pending',
      'confirmed',
      'cancellation_requested',
      'disputed'
    ))
);

create index bookings_turf_session_idx on public.bookings (turf_id, session_date, status);
create index bookings_owner_status_created_idx on public.bookings (owner_id, status, created_at desc);
create index bookings_customer_created_idx on public.bookings (customer_id, created_at desc);
create index bookings_created_at_status_idx on public.bookings (created_at desc, status);
create index bookings_session_date_status_idx on public.bookings (session_date, status);
create index bookings_payment_verified_at_idx
  on public.bookings (payment_verified_at desc)
  where payment_verified_at is not null;
create index bookings_completed_at_idx
  on public.bookings (completed_at desc)
  where completed_at is not null;
create index bookings_owner_deadline_idx
  on public.bookings (owner_response_deadline_at)
  where status = 'pending_owner_approval' and owner_response_deadline_at is not null;
create index bookings_payment_deadline_idx
  on public.bookings (payment_deadline_at)
  where status = 'accepted_awaiting_payment' and payment_deadline_at is not null;

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function private.set_updated_at();

-- Ensure bookings.owner_id always matches turfs.owner_id and slot does not fall inside a blocked_period
create or replace function private.validate_booking_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_turf_owner_id uuid;
  v_turf_approved boolean;
begin
  select owner_id, (approval_status = 'approved' and is_active = true)
    into v_turf_owner_id, v_turf_approved
  from public.turfs
  where id = new.turf_id;

  if v_turf_owner_id is null then
    raise exception 'Referenced turf % does not exist', new.turf_id
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' and not v_turf_approved then
    raise exception 'Cannot create a booking for an unapproved or inactive turf'
      using errcode = '22023';
  end if;

  new.owner_id := v_turf_owner_id;

  if tg_op = 'INSERT' and exists (
    select 1
    from public.blocked_periods bp
    where bp.turf_id = new.turf_id
      and bp.period_range && tstzrange(new.slot_start, new.slot_end, '[)')
  ) then
    raise exception 'Requested time slot overlaps an owner blocked period'
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

create trigger bookings_validate_integrity
  before insert or update of turf_id, owner_id, slot_start, slot_end on public.bookings
  for each row execute function private.validate_booking_integrity();

-- Ensure blocked_periods cannot overwrite an existing confirmed booking (PRD 5.3)
create or replace function private.prevent_block_over_confirmed_booking()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.bookings b
    where b.turf_id = new.turf_id
      and b.status in ('confirmed', 'cancellation_requested', 'disputed')
      and b.slot_range && tstzrange(new.starts_at, new.ends_at, '[)')
  ) then
    raise exception 'Blocked period cannot overlap an existing confirmed booking'
      using errcode = '23P01';
  end if;
  return new;
end;
$$;

create trigger blocked_periods_no_confirmed_overlap
  before insert or update of turf_id, starts_at, ends_at on public.blocked_periods
  for each row execute function private.prevent_block_over_confirmed_booking();

-- 11. booking_status_history (append-only audit trail)
create table public.booking_status_history (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  from_status public.booking_status,
  to_status public.booking_status not null,
  changed_by uuid references public.users(id) on delete set null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index booking_status_history_booking_id_idx
  on public.booking_status_history (booking_id, created_at desc);
create index booking_status_history_changed_by_idx
  on public.booking_status_history (changed_by) where changed_by is not null;

create trigger booking_status_history_immutable
  before update or delete on public.booking_status_history
  for each row execute function private.prevent_ledger_mutation();

-- 12. customer_payments (direct customer-to-owner payment records)
create table public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  customer_id uuid not null references public.users(id) on delete restrict,
  owner_id uuid not null references public.users(id) on delete restrict,
  payment_method public.payment_method not null,
  amount_bdt numeric(12,2) not null check (amount_bdt > 0),
  transaction_reference text,
  paid_at timestamptz,
  evidence_storage_path text,
  status public.payment_status not null default 'evidence_submitted',
  rejection_reason text,
  verified_by uuid references public.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customer_payments_booking_id_idx on public.customer_payments (booking_id, created_at desc);
create index customer_payments_customer_id_idx on public.customer_payments (customer_id, created_at desc);
create index customer_payments_owner_status_idx on public.customer_payments (owner_id, status, created_at desc);
create index customer_payments_verified_by_idx
  on public.customer_payments (verified_by) where verified_by is not null;

create trigger customer_payments_set_updated_at
  before update on public.customer_payments
  for each row execute function private.set_updated_at();

-- 13. payment_verification_history (immutable audit trail)
create table public.payment_verification_history (
  id uuid primary key default gen_random_uuid(),
  customer_payment_id uuid not null references public.customer_payments(id) on delete restrict,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  action text not null
    check (action in ('submitted', 'verified', 'rejected', 'additional_evidence_requested', 'cash_received', 'refunded')),
  from_status public.payment_status,
  to_status public.payment_status not null,
  acted_by uuid not null references public.users(id) on delete restrict,
  notes text,
  created_at timestamptz not null default now()
);

create index payment_verification_history_payment_idx
  on public.payment_verification_history (customer_payment_id, created_at desc);
create index payment_verification_history_booking_idx
  on public.payment_verification_history (booking_id, created_at desc);
create index payment_verification_history_acted_by_idx
  on public.payment_verification_history (acted_by);

create trigger payment_verification_history_immutable
  before update or delete on public.payment_verification_history
  for each row execute function private.prevent_ledger_mutation();

-- 14. commission_statements (monthly owner statements)
create table public.commission_statements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete restrict,
  statement_month date not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  total_eligible_bookings_bdt numeric(12,2) not null default 0,
  total_commission_bdt numeric(12,2) not null default 0,
  total_adjustments_bdt numeric(12,2) not null default 0,
  total_settled_bdt numeric(12,2) not null default 0,
  outstanding_bdt numeric(12,2) not null default 0,
  status text not null default 'open'
    check (status in ('open', 'issued', 'partially_paid', 'settled', 'overdue')),
  issued_at timestamptz,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commission_statements_owner_month_unique unique (owner_id, statement_month),
  constraint commission_statements_valid_period check (period_end > period_start)
);

create index commission_statements_owner_idx on public.commission_statements (owner_id, statement_month desc);
create index commission_statements_status_idx on public.commission_statements (status, statement_month desc);

create trigger commission_statements_set_updated_at
  before update on public.commission_statements
  for each row execute function private.set_updated_at();

-- 15. commission_ledger (strictly immutable append-only financial ledger)
create table public.commission_ledger (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete restrict,
  owner_id uuid not null references public.users(id) on delete restrict,
  statement_id uuid references public.commission_statements(id) on delete restrict,
  entry_type public.commission_entry_type not null,
  eligible_booking_amount_bdt numeric(12,2) not null,
  commission_rate numeric(5,2) not null check (commission_rate >= 0 and commission_rate <= 100),
  -- Positive for accruals/upward adjustments; negative for reversals/settlements
  commission_amount_bdt numeric(12,2) not null,
  reason text,
  settlement_reference text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index commission_ledger_owner_created_idx on public.commission_ledger (owner_id, created_at desc);
create index commission_ledger_booking_id_idx on public.commission_ledger (booking_id) where booking_id is not null;
create index commission_ledger_statement_id_idx on public.commission_ledger (statement_id) where statement_id is not null;
create index commission_ledger_created_by_idx on public.commission_ledger (created_by) where created_by is not null;

create trigger commission_ledger_immutable
  before update or delete on public.commission_ledger
  for each row execute function private.prevent_ledger_mutation();

-- 16. commission_payments (owner-to-platform commission settlement records)
create table public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete restrict,
  statement_id uuid references public.commission_statements(id) on delete restrict,
  amount_bdt numeric(12,2) not null check (amount_bdt > 0),
  payment_method public.payment_method not null,
  transaction_reference text,
  evidence_storage_path text,
  paid_at timestamptz,
  status text not null default 'submitted'
    check (status in ('submitted', 'confirmed', 'rejected')),
  submitted_by uuid not null references public.users(id) on delete restrict,
  confirmed_by uuid references public.users(id) on delete set null,
  confirmed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index commission_payments_owner_idx on public.commission_payments (owner_id, created_at desc);
create index commission_payments_statement_idx on public.commission_payments (statement_id) where statement_id is not null;
create index commission_payments_submitted_by_idx on public.commission_payments (submitted_by);
create index commission_payments_confirmed_by_idx
  on public.commission_payments (confirmed_by) where confirmed_by is not null;

create trigger commission_payments_set_updated_at
  before update on public.commission_payments
  for each row execute function private.set_updated_at();
