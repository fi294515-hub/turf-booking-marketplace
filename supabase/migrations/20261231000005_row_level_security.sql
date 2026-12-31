-- ============================================================================
-- Migration 0005: Row Level Security (RLS), Privilege Guards & Role Isolation
-- Follows Supabase Postgres Best Practices:
--   - RLS enabled on EVERY table in public
--   - Uses (select auth.uid()) to evaluate once per statement
--   - Uses explicit TO anon / TO authenticated (never deprecated auth.role())
--   - Single consolidated permissive policy per (table, role, command) to avoid
--     multiple_permissive_policies performance warnings
--   - UPDATE policies always define both USING and WITH CHECK
--   - SECURITY DEFINER helpers live in non-exposed `private` schema
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Private RLS Helper Functions (non-exposed schema, strict auth.uid() checks)
-- ----------------------------------------------------------------------------
create or replace function private.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select u.role
  from public.users u
  where u.id = (select auth.uid())
    and u.status = 'active';
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role = 'admin'
      and u.status = 'active'
  );
$$;

create or replace function private.is_active_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role = 'owner'
      and u.status = 'active'
  );
$$;

create or replace function private.is_active_customer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role = 'customer'
      and u.status = 'active'
  );
$$;

create or replace function private.owns_turf(p_turf_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.turfs t
    join public.users u on u.id = t.owner_id
    where t.id = p_turf_id
      and t.owner_id = (select auth.uid())
      and u.role = 'owner'
      and u.status = 'active'
  );
$$;

revoke all on function private.current_user_role() from public, anon, authenticated;
revoke all on function private.is_admin() from public, anon, authenticated;
revoke all on function private.is_active_owner() from public, anon, authenticated;
revoke all on function private.is_active_customer() from public, anon, authenticated;
revoke all on function private.owns_turf(uuid) from public, anon, authenticated;

grant execute on function private.current_user_role() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_active_owner() to authenticated;
grant execute on function private.is_active_customer() to authenticated;
grant execute on function private.owns_turf(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Column-Level Privilege Escalation Guards (defense in depth alongside RLS)
-- Blocks authenticated non-admin users from altering sensitive governance columns
-- ----------------------------------------------------------------------------
create or replace function private.guard_users_privileged_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if new.role is distinct from old.role
      or new.status is distinct from old.status
      or new.suspended_at is distinct from old.suspended_at
      or new.suspended_reason is distinct from old.suspended_reason
      or new.email is distinct from old.email
    then
      raise exception 'Insufficient privileges to modify protected user fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger users_guard_privileged_columns
  before update on public.users
  for each row execute function private.guard_users_privileged_columns();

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
    then
      raise exception 'Insufficient privileges to modify protected owner verification or commission fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger owner_profiles_guard_privileged_columns
  before update on public.owner_profiles
  for each row execute function private.guard_owner_profiles_privileged_columns();

create or replace function private.guard_turfs_privileged_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if new.owner_id is distinct from old.owner_id
      or new.approval_status is distinct from old.approval_status
      or new.is_featured is distinct from old.is_featured
      or new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at
      or new.rejection_reason is distinct from old.rejection_reason
      or new.average_rating is distinct from old.average_rating
      or new.review_count is distinct from old.review_count
      or (new.is_active = true and old.approval_status <> 'approved')
    then
      raise exception 'Owners cannot self-approve, reassign, or modify protected turf governance fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger turfs_guard_privileged_columns
  before update on public.turfs
  for each row execute function private.guard_turfs_privileged_columns();

-- ----------------------------------------------------------------------------
-- Enable RLS on ALL 25 tables in public
-- ----------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.customer_profiles enable row level security;
alter table public.owner_profiles enable row level security;
alter table public.turfs enable row level security;
alter table public.turf_approval_history enable row level security;
alter table public.turf_images enable row level security;
alter table public.turf_facilities enable row level security;
alter table public.turf_operating_hours enable row level security;
alter table public.turf_slots enable row level security;
alter table public.blocked_periods enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_status_history enable row level security;
alter table public.customer_payments enable row level security;
alter table public.payment_verification_history enable row level security;
alter table public.commission_statements enable row level security;
alter table public.commission_ledger enable row level security;
alter table public.commission_payments enable row level security;
alter table public.cancellation_requests enable row level security;
alter table public.refund_requests enable row level security;
alter table public.reviews enable row level security;
alter table public.favorites enable row level security;
alter table public.notifications enable row level security;
alter table public.disputes enable row level security;
alter table public.audit_logs enable row level security;
alter table public.platform_settings enable row level security;

-- ----------------------------------------------------------------------------
-- 1. users
-- ----------------------------------------------------------------------------
create policy "users_select"
  on public.users for select
  to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "users_insert"
  on public.users for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "users_update"
  on public.users for update
  to authenticated
  using ((id = (select auth.uid()) and status = 'active') or (select private.is_admin()))
  with check ((id = (select auth.uid()) and status = 'active') or (select private.is_admin()));

create policy "users_delete"
  on public.users for delete
  to authenticated
  using ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 2. customer_profiles
-- ----------------------------------------------------------------------------
create policy "customer_profiles_select"
  on public.customer_profiles for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "customer_profiles_insert"
  on public.customer_profiles for insert
  to authenticated
  with check (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "customer_profiles_update"
  on public.customer_profiles for update
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()))
  with check (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "customer_profiles_delete"
  on public.customer_profiles for delete
  to authenticated
  using ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 3. owner_profiles
-- ----------------------------------------------------------------------------
create policy "owner_profiles_select"
  on public.owner_profiles for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "owner_profiles_insert"
  on public.owner_profiles for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "owner_profiles_update"
  on public.owner_profiles for update
  to authenticated
  using (
    (user_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  )
  with check (
    (user_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  );

create policy "owner_profiles_delete"
  on public.owner_profiles for delete
  to authenticated
  using ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 4. turfs (public sees ONLY approved + active turfs; owners cannot self-approve)
-- ----------------------------------------------------------------------------
create policy "turfs_select_anon"
  on public.turfs for select
  to anon
  using (approval_status = 'approved' and is_active = true);

create policy "turfs_select_authenticated"
  on public.turfs for select
  to authenticated
  using (
    (approval_status = 'approved' and is_active = true)
    or (owner_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  );

create policy "turfs_insert"
  on public.turfs for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "turfs_update"
  on public.turfs for update
  to authenticated
  using (
    (owner_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  )
  with check (
    (owner_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  );

create policy "turfs_delete"
  on public.turfs for delete
  to authenticated
  using ((select private.is_admin()));

-- 4b. turf_approval_history
create policy "turf_approval_history_select"
  on public.turf_approval_history for select
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_approval_history_insert"
  on public.turf_approval_history for insert
  to authenticated
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 5. turf_images
-- ----------------------------------------------------------------------------
create policy "turf_images_select_anon"
  on public.turf_images for select
  to anon
  using (
    exists (
      select 1 from public.turfs t
      where t.id = turf_images.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_images_select_authenticated"
  on public.turf_images for select
  to authenticated
  using (
    (select private.owns_turf(turf_id))
    or (select private.is_admin())
    or exists (
      select 1 from public.turfs t
      where t.id = turf_images.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_images_insert"
  on public.turf_images for insert
  to authenticated
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_images_update"
  on public.turf_images for update
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()))
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_images_delete"
  on public.turf_images for delete
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 6. turf_facilities
-- ----------------------------------------------------------------------------
create policy "turf_facilities_select_anon"
  on public.turf_facilities for select
  to anon
  using (
    exists (
      select 1 from public.turfs t
      where t.id = turf_facilities.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_facilities_select_authenticated"
  on public.turf_facilities for select
  to authenticated
  using (
    (select private.owns_turf(turf_id))
    or (select private.is_admin())
    or exists (
      select 1 from public.turfs t
      where t.id = turf_facilities.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_facilities_insert"
  on public.turf_facilities for insert
  to authenticated
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_facilities_update"
  on public.turf_facilities for update
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()))
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_facilities_delete"
  on public.turf_facilities for delete
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 7. turf_operating_hours
-- ----------------------------------------------------------------------------
create policy "turf_operating_hours_select_anon"
  on public.turf_operating_hours for select
  to anon
  using (
    exists (
      select 1 from public.turfs t
      where t.id = turf_operating_hours.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_operating_hours_select_authenticated"
  on public.turf_operating_hours for select
  to authenticated
  using (
    (select private.owns_turf(turf_id))
    or (select private.is_admin())
    or exists (
      select 1 from public.turfs t
      where t.id = turf_operating_hours.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_operating_hours_insert"
  on public.turf_operating_hours for insert
  to authenticated
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_operating_hours_update"
  on public.turf_operating_hours for update
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()))
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_operating_hours_delete"
  on public.turf_operating_hours for delete
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 8. turf_slots
-- ----------------------------------------------------------------------------
create policy "turf_slots_select_anon"
  on public.turf_slots for select
  to anon
  using (
    is_active = true
    and exists (
      select 1 from public.turfs t
      where t.id = turf_slots.turf_id
        and t.approval_status = 'approved'
        and t.is_active = true
    )
  );

create policy "turf_slots_select_authenticated"
  on public.turf_slots for select
  to authenticated
  using (
    (select private.owns_turf(turf_id))
    or (select private.is_admin())
    or (
      is_active = true
      and exists (
        select 1 from public.turfs t
        where t.id = turf_slots.turf_id
          and t.approval_status = 'approved'
          and t.is_active = true
      )
    )
  );

create policy "turf_slots_insert"
  on public.turf_slots for insert
  to authenticated
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_slots_update"
  on public.turf_slots for update
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()))
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "turf_slots_delete"
  on public.turf_slots for delete
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 9. blocked_periods (never exposed directly to customers; server availability API computes open slots)
-- ----------------------------------------------------------------------------
create policy "blocked_periods_select"
  on public.blocked_periods for select
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "blocked_periods_insert"
  on public.blocked_periods for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and ((select private.owns_turf(turf_id)) or (select private.is_admin()))
  );

create policy "blocked_periods_update"
  on public.blocked_periods for update
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()))
  with check ((select private.owns_turf(turf_id)) or (select private.is_admin()));

create policy "blocked_periods_delete"
  on public.blocked_periods for delete
  to authenticated
  using ((select private.owns_turf(turf_id)) or (select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 10–11. bookings & booking_status_history
-- Mutations happen via server-side transactional booking engine (service role)
-- ----------------------------------------------------------------------------
create policy "bookings_select"
  on public.bookings for select
  to authenticated
  using (
    customer_id = (select auth.uid())
    or owner_id = (select auth.uid())
    or (select private.is_admin())
  );

create policy "bookings_insert"
  on public.bookings for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "bookings_update"
  on public.bookings for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "bookings_delete"
  on public.bookings for delete
  to authenticated
  using ((select private.is_admin()));

create policy "booking_status_history_select"
  on public.booking_status_history for select
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.bookings b
      where b.id = booking_status_history.booking_id
        and (b.customer_id = (select auth.uid()) or b.owner_id = (select auth.uid()))
    )
  );

create policy "booking_status_history_insert"
  on public.booking_status_history for insert
  to authenticated
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 12–13. customer_payments & payment_verification_history
-- ----------------------------------------------------------------------------
create policy "customer_payments_select"
  on public.customer_payments for select
  to authenticated
  using (
    customer_id = (select auth.uid())
    or owner_id = (select auth.uid())
    or (select private.is_admin())
  );

create policy "customer_payments_insert"
  on public.customer_payments for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "customer_payments_update"
  on public.customer_payments for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "payment_verification_history_select"
  on public.payment_verification_history for select
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.bookings b
      where b.id = payment_verification_history.booking_id
        and (b.customer_id = (select auth.uid()) or b.owner_id = (select auth.uid()))
    )
  );

create policy "payment_verification_history_insert"
  on public.payment_verification_history for insert
  to authenticated
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 14–16. commission_statements, commission_ledger, commission_payments
-- Strictly isolated from customers and from other owners
-- ----------------------------------------------------------------------------
create policy "commission_statements_select"
  on public.commission_statements for select
  to authenticated
  using (
    (owner_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  );

create policy "commission_statements_insert"
  on public.commission_statements for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "commission_statements_update"
  on public.commission_statements for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "commission_ledger_select"
  on public.commission_ledger for select
  to authenticated
  using (
    (owner_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  );

create policy "commission_ledger_insert"
  on public.commission_ledger for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "commission_payments_select"
  on public.commission_payments for select
  to authenticated
  using (
    (owner_id = (select auth.uid()) and (select private.is_active_owner()))
    or (select private.is_admin())
  );

create policy "commission_payments_insert"
  on public.commission_payments for insert
  to authenticated
  with check (
    (
      owner_id = (select auth.uid())
      and submitted_by = (select auth.uid())
      and status = 'submitted'
      and (select private.is_active_owner())
    )
    or (select private.is_admin())
  );

create policy "commission_payments_update"
  on public.commission_payments for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 17–18. cancellation_requests & refund_requests
-- ----------------------------------------------------------------------------
create policy "cancellation_requests_select"
  on public.cancellation_requests for select
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.bookings b
      where b.id = cancellation_requests.booking_id
        and (b.customer_id = (select auth.uid()) or b.owner_id = (select auth.uid()))
    )
  );

create policy "cancellation_requests_insert"
  on public.cancellation_requests for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "cancellation_requests_update"
  on public.cancellation_requests for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "refund_requests_select"
  on public.refund_requests for select
  to authenticated
  using (
    customer_id = (select auth.uid())
    or (select private.is_admin())
    or exists (
      select 1 from public.bookings b
      where b.id = refund_requests.booking_id
        and b.owner_id = (select auth.uid())
    )
  );

create policy "refund_requests_insert"
  on public.refund_requests for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "refund_requests_update"
  on public.refund_requests for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 19. reviews
-- ----------------------------------------------------------------------------
create policy "reviews_select_anon"
  on public.reviews for select
  to anon
  using (moderation_status = 'published');

create policy "reviews_select_authenticated"
  on public.reviews for select
  to authenticated
  using (
    moderation_status = 'published'
    or customer_id = (select auth.uid())
    or (select private.owns_turf(turf_id))
    or (select private.is_admin())
  );

create policy "reviews_insert"
  on public.reviews for insert
  to authenticated
  with check (
    (
      customer_id = (select auth.uid())
      and (select private.is_active_customer())
      and moderation_status = 'published'
      and owner_response is null
    )
    or (select private.is_admin())
  );

create policy "reviews_update"
  on public.reviews for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "reviews_delete"
  on public.reviews for delete
  to authenticated
  using ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 20. favorites
-- ----------------------------------------------------------------------------
create policy "favorites_select"
  on public.favorites for select
  to authenticated
  using (
    (customer_id = (select auth.uid()) and (select private.is_active_customer()))
    or (select private.is_admin())
  );

create policy "favorites_insert"
  on public.favorites for insert
  to authenticated
  with check (
    (customer_id = (select auth.uid()) and (select private.is_active_customer()))
    or (select private.is_admin())
  );

create policy "favorites_delete"
  on public.favorites for delete
  to authenticated
  using (
    (customer_id = (select auth.uid()) and (select private.is_active_customer()))
    or (select private.is_admin())
  );

-- ----------------------------------------------------------------------------
-- 21. notifications
-- ----------------------------------------------------------------------------
create policy "notifications_select"
  on public.notifications for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "notifications_insert"
  on public.notifications for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "notifications_update"
  on public.notifications for update
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()))
  with check (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "notifications_delete"
  on public.notifications for delete
  to authenticated
  using ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 22. disputes
-- ----------------------------------------------------------------------------
create policy "disputes_select"
  on public.disputes for select
  to authenticated
  using (
    raised_by = (select auth.uid())
    or against_user_id = (select auth.uid())
    or (select private.is_admin())
    or exists (
      select 1 from public.bookings b
      where b.id = disputes.booking_id
        and (b.customer_id = (select auth.uid()) or b.owner_id = (select auth.uid()))
    )
  );

create policy "disputes_insert"
  on public.disputes for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "disputes_update"
  on public.disputes for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 23. audit_logs (immutable; admin read & insert only via RLS)
-- ----------------------------------------------------------------------------
create policy "audit_logs_select"
  on public.audit_logs for select
  to authenticated
  using ((select private.is_admin()));

create policy "audit_logs_insert"
  on public.audit_logs for insert
  to authenticated
  with check ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 24. platform_settings (public read of non-sensitive policy values via authenticated; admin-only writes)
-- ----------------------------------------------------------------------------
create policy "platform_settings_select"
  on public.platform_settings for select
  to authenticated
  using (true);

create policy "platform_settings_insert"
  on public.platform_settings for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "platform_settings_update"
  on public.platform_settings for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "platform_settings_delete"
  on public.platform_settings for delete
  to authenticated
  using ((select private.is_admin()));
