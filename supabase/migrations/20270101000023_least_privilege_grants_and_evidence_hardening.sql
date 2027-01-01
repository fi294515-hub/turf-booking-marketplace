-- ============================================================================
-- Migration 0023: Least-Privilege PostgreSQL Grants, Function Hardening (#7) &
--                 Strict Private Payment Evidence Storage + Access Logging (#8)
-- ============================================================================

-- 1. Immutable payment evidence access audit table (service_role only)
create table if not exists public.payment_evidence_access_logs (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.customer_payments(id) on delete restrict,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  accessed_by uuid not null references public.users(id) on delete restrict,
  actor_role public.user_role not null,
  booking_status public.booking_status not null,
  is_disputed boolean not null default false,
  signed_url_ttl_seconds integer not null check (signed_url_ttl_seconds > 0 and signed_url_ttl_seconds <= 300),
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists payment_evidence_access_logs_payment_idx
  on public.payment_evidence_access_logs (payment_id, created_at desc);
create index if not exists payment_evidence_access_logs_booking_idx
  on public.payment_evidence_access_logs (booking_id, created_at desc);
create index if not exists payment_evidence_access_logs_actor_idx
  on public.payment_evidence_access_logs (accessed_by, created_at desc);

alter table public.payment_evidence_access_logs enable row level security;

drop trigger if exists payment_evidence_access_logs_immutable on public.payment_evidence_access_logs;
create trigger payment_evidence_access_logs_immutable
  before update or delete on public.payment_evidence_access_logs
  for each row execute function private.prevent_ledger_mutation();

-- Admin-only read policy (mutations strictly via service_role server API)
drop policy if exists "payment_evidence_access_logs_admin_select" on public.payment_evidence_access_logs;
create policy "payment_evidence_access_logs_admin_select"
  on public.payment_evidence_access_logs for select
  to authenticated
  using ((select private.is_admin()));

-- 2. Lock down `payment-evidence` storage bucket:
--    Ensure bucket is strictly private AND remove direct client INSERT/SELECT policies
--    so ALL uploads pass through server-side magic-byte/dimension/EXIF sanitization
--    and ALL reads pass through server-side booking ownership check + short-lived signed URLs + logging.
update storage.buckets
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'payment-evidence';

drop policy if exists "payment_evidence_scoped_select" on storage.objects;
drop policy if exists "payment_evidence_scoped_insert" on storage.objects;
drop policy if exists "payment_evidence_scoped_update" on storage.objects;
drop policy if exists "payment_evidence_scoped_delete" on storage.objects;

revoke all on function private.can_access_booking_evidence_path(text) from public, anon, authenticated;

-- 3. Restrict `platform_settings` RLS so non-admin authenticated users cannot read
--    internal security governance settings (e.g., security_contact_email, admin_security_policy)
drop policy if exists "platform_settings_select_authenticated" on public.platform_settings;
drop policy if exists "platform_settings_authenticated_select" on public.platform_settings;
drop policy if exists "platform_settings_public_read" on public.platform_settings;
drop policy if exists "platform_settings_select_safe_policies" on public.platform_settings;

create policy "platform_settings_select_safe_policies"
  on public.platform_settings for select
  to authenticated
  using (
    (select private.is_admin())
    or key in (
      'cash_at_venue_enabled',
      'owner_response_deadline_minutes',
      'customer_payment_deadline_minutes',
      'default_slot_duration_minutes',
      'cancellation_policy',
      'refund_policy',
      'booking_confirmation_policy',
      'review_eligibility_policy'
    )
  );

-- 4. Least-privilege PostgreSQL table grants across ALL public tables
--    Prevents reliance on RLS alone (defense in depth against direct Supabase REST abuse).
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- 4a. `anon`: READ-ONLY strictly on public marketplace discovery tables (ZERO writes anywhere)
grant select on
  public.turfs,
  public.turf_images,
  public.turf_facilities,
  public.turf_operating_hours,
  public.turf_slots,
  public.turf_busy_slots,
  public.reviews,
  public.announcements,
  public.promotions
to anon;

-- 4b. `authenticated`: SELECT strictly on RLS-scoped domain tables
--     (internal audit_logs, turf_approval_history, review_reports, payment_evidence_access_logs
--      are read via verified admin service-role services only)
grant select on
  public.turfs,
  public.turf_images,
  public.turf_facilities,
  public.turf_operating_hours,
  public.turf_slots,
  public.turf_busy_slots,
  public.blocked_periods,
  public.reviews,
  public.announcements,
  public.promotions,
  public.users,
  public.customer_profiles,
  public.owner_profiles,
  public.bookings,
  public.booking_status_history,
  public.customer_payments,
  public.payment_verification_history,
  public.commission_ledger,
  public.commission_statements,
  public.commission_payments,
  public.cancellation_requests,
  public.refund_requests,
  public.favorites,
  public.notifications,
  public.disputes,
  public.platform_settings,
  public.admin_approval_requests
to authenticated;

-- 4c. `authenticated`: Minimal write grants ONLY on the 11 RLS + trigger-guarded
--     profile/preference/facility tables. ZERO direct writes on ALL financial,
--     booking, payment, commission, review, dispute, refund, audit, and governance tables.
grant update on public.users to authenticated;
grant insert, update on public.customer_profiles to authenticated;
grant update on public.owner_profiles to authenticated;
grant insert, update, delete on public.favorites to authenticated;
grant update on public.notifications to authenticated;
grant update on public.turfs to authenticated;
grant insert, delete on public.turf_facilities to authenticated;
grant insert, update, delete on public.turf_images to authenticated;
grant insert, update on public.turf_operating_hours to authenticated;
grant insert, update, delete on public.turf_slots to authenticated;
grant insert, delete on public.blocked_periods to authenticated;

-- 5. Lock down execute privileges on internal trigger functions in `private` schema
revoke all on function private.guard_notifications_privileged_columns() from public, anon, authenticated;
revoke all on function private.guard_owner_profiles_privileged_columns() from public, anon, authenticated;
revoke all on function private.guard_turfs_privileged_columns() from public, anon, authenticated;
revoke all on function private.guard_users_privileged_columns() from public, anon, authenticated;
revoke all on function private.prevent_block_over_confirmed_booking() from public, anon, authenticated;
revoke all on function private.prevent_ledger_mutation() from public, anon, authenticated;
revoke all on function private.set_updated_at() from public, anon, authenticated;
revoke all on function private.validate_booking_integrity() from public, anon, authenticated;
revoke all on function private.validate_review_eligibility() from public, anon, authenticated;
