-- ============================================================================
-- Migration 0025: Separate `anon` and `authenticated` SELECT policies on
-- `announcements` and `promotions` so `anon` never evaluates `private.is_admin()`
-- (caught by direct Supabase PostgREST allow/deny test suite).
-- ============================================================================

drop policy if exists "announcements_select_active" on public.announcements;
drop policy if exists "announcements_admin_manage" on public.announcements;

create policy "announcements_anon_select_active"
  on public.announcements for select
  to anon
  using (
    is_active = true
    and starts_at <= now()
    and (ends_at is null or ends_at > now())
  );

create policy "announcements_authenticated_select"
  on public.announcements for select
  to authenticated
  using (
    (select private.is_admin())
    or (
      is_active = true
      and starts_at <= now()
      and (ends_at is null or ends_at > now())
    )
  );

drop policy if exists "promotions_select_active" on public.promotions;
drop policy if exists "promotions_admin_manage" on public.promotions;

create policy "promotions_anon_select_active"
  on public.promotions for select
  to anon
  using (
    is_active = true
    and valid_from <= now()
    and (valid_until is null or valid_until > now())
  );

create policy "promotions_authenticated_select"
  on public.promotions for select
  to authenticated
  using (
    (select private.is_admin())
    or (
      is_active = true
      and valid_from <= now()
      and (valid_until is null or valid_until > now())
    )
  );
