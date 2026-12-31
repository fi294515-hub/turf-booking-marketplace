-- ============================================================================
-- Migration 0004: Cancellations, Refunds, Reviews, Favorites, Notifications,
-- Disputes, Audit Logs & Platform Settings (Tables 17–24)
-- ============================================================================

-- 17. cancellation_requests
create table public.cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  requested_by uuid not null references public.users(id) on delete restrict,
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index cancellation_requests_booking_idx on public.cancellation_requests (booking_id, created_at desc);
create index cancellation_requests_requested_by_idx on public.cancellation_requests (requested_by);
create index cancellation_requests_reviewed_by_idx
  on public.cancellation_requests (reviewed_by) where reviewed_by is not null;
create index cancellation_requests_status_idx on public.cancellation_requests (status, created_at desc);

create trigger cancellation_requests_set_updated_at
  before update on public.cancellation_requests
  for each row execute function private.set_updated_at();

-- 18. refund_requests
create table public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  cancellation_request_id uuid references public.cancellation_requests(id) on delete set null,
  customer_id uuid not null references public.users(id) on delete restrict,
  amount_bdt numeric(12,2) not null check (amount_bdt > 0),
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'processed')),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index refund_requests_booking_idx on public.refund_requests (booking_id);
create index refund_requests_cancellation_idx
  on public.refund_requests (cancellation_request_id) where cancellation_request_id is not null;
create index refund_requests_customer_idx on public.refund_requests (customer_id, created_at desc);
create index refund_requests_reviewed_by_idx
  on public.refund_requests (reviewed_by) where reviewed_by is not null;
create index refund_requests_status_idx on public.refund_requests (status, created_at desc);

create trigger refund_requests_set_updated_at
  before update on public.refund_requests
  for each row execute function private.set_updated_at();

-- 19. reviews (strictly one review per completed eligible booking)
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete restrict,
  turf_id uuid not null references public.turfs(id) on delete cascade,
  customer_id uuid not null references public.users(id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  owner_response text,
  owner_responded_at timestamptz,
  moderation_status text not null default 'published'
    check (moderation_status in ('published', 'flagged', 'hidden', 'removed')),
  moderated_by uuid references public.users(id) on delete set null,
  moderated_at timestamptz,
  report_count integer not null default 0 check (report_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reviews_turf_published_idx
  on public.reviews (turf_id, created_at desc)
  where moderation_status = 'published';
create index reviews_customer_idx on public.reviews (customer_id, created_at desc);
create index reviews_moderated_by_idx on public.reviews (moderated_by) where moderated_by is not null;

create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function private.set_updated_at();

-- Enforce review eligibility at database level (PRD Section 12)
create or replace function private.validate_review_eligibility()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_booking record;
begin
  select id, turf_id, customer_id, status
    into v_booking
  from public.bookings
  where id = new.booking_id;

  if v_booking.id is null then
    raise exception 'Booking % not found for review', new.booking_id
      using errcode = '23503';
  end if;

  if v_booking.customer_id <> new.customer_id or v_booking.turf_id <> new.turf_id then
    raise exception 'Review customer or turf does not match booking'
      using errcode = '42501';
  end if;

  if v_booking.status <> 'completed' then
    raise exception 'Only completed bookings are eligible for reviews'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create trigger reviews_validate_eligibility
  before insert on public.reviews
  for each row execute function private.validate_review_eligibility();

-- Keep turfs.average_rating and turfs.review_count synchronized from published reviews
create or replace function private.sync_turf_rating_summary()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_turf_id uuid;
begin
  v_turf_id := coalesce(new.turf_id, old.turf_id);

  update public.turfs t
  set
    review_count = coalesce(stats.cnt, 0),
    average_rating = coalesce(stats.avg_rating, 0)
  from (
    select
      count(*)::integer as cnt,
      round(avg(rating)::numeric, 2) as avg_rating
    from public.reviews
    where turf_id = v_turf_id
      and moderation_status = 'published'
  ) stats
  where t.id = v_turf_id;

  return null;
end;
$$;

revoke execute on function private.sync_turf_rating_summary() from public, anon, authenticated;

create trigger reviews_sync_turf_rating
  after insert or update of rating, moderation_status or delete on public.reviews
  for each row execute function private.sync_turf_rating_summary();

-- 20. favorites
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.users(id) on delete cascade,
  turf_id uuid not null references public.turfs(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint favorites_customer_turf_unique unique (customer_id, turf_id)
);

create index favorites_customer_idx on public.favorites (customer_id, created_at desc);
create index favorites_turf_idx on public.favorites (turf_id);

create trigger favorites_set_updated_at
  before update on public.favorites
  for each row execute function private.set_updated_at();

-- 21. notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  event_type text not null,
  channel public.notification_channel not null default 'in_app',
  title text not null,
  body text not null,
  action_url text,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where is_read = false;
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

create trigger notifications_set_updated_at
  before update on public.notifications
  for each row execute function private.set_updated_at();

-- 22. disputes
create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  raised_by uuid not null references public.users(id) on delete restrict,
  against_user_id uuid references public.users(id) on delete set null,
  subject text not null,
  description text not null,
  owner_response text,
  status text not null default 'open'
    check (status in ('open', 'under_review', 'resolved', 'closed')),
  resolution text,
  internal_notes text,
  assigned_admin_id uuid references public.users(id) on delete set null,
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index disputes_booking_idx on public.disputes (booking_id);
create index disputes_raised_by_idx on public.disputes (raised_by);
create index disputes_against_user_idx on public.disputes (against_user_id) where against_user_id is not null;
create index disputes_assigned_admin_idx on public.disputes (assigned_admin_id) where assigned_admin_id is not null;
create index disputes_resolved_by_idx on public.disputes (resolved_by) where resolved_by is not null;
create index disputes_status_idx on public.disputes (status, created_at desc);

create trigger disputes_set_updated_at
  before update on public.disputes
  for each row execute function private.set_updated_at();

-- 23. audit_logs (immutable security & administrative audit log)
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id) on delete set null,
  actor_role public.user_role,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  reason text,
  ip_address inet,
  created_at timestamptz not null default now()
);

create index audit_logs_actor_created_idx on public.audit_logs (actor_id, created_at desc) where actor_id is not null;
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);

create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.prevent_ledger_mutation();

-- 24. platform_settings (configurable business policies — PRD Section 20)
create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  description text not null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index platform_settings_updated_by_idx
  on public.platform_settings (updated_by) where updated_by is not null;

create trigger platform_settings_set_updated_at
  before update on public.platform_settings
  for each row execute function private.set_updated_at();

-- Seed baseline configurable policies (idempotent)
insert into public.platform_settings (key, value, description)
values
  ('default_commission_percent', '10'::jsonb, 'Global default platform commission percentage on eligible bookings'),
  ('owner_response_deadline_minutes', '15'::jsonb, 'Minutes an owner has to accept or reject a booking request before expiration'),
  ('customer_payment_deadline_minutes', '15'::jsonb, 'Minutes a customer has to submit payment after owner acceptance before expiration'),
  ('default_slot_duration_minutes', '60'::jsonb, 'Default turf booking slot duration in minutes'),
  ('cash_at_venue_enabled', 'false'::jsonb, 'Whether cash-at-venue payment workflow is enabled platform-wide'),
  ('booking_confirmation_policy', '{"requireOwnerPaymentVerification": true, "allowCashConfirmationWithoutPrepay": false}'::jsonb, 'Conditions required before a booking transitions to confirmed'),
  ('cancellation_policy', '{"customerFreeCancelHoursBeforeSlot": 12, "allowCustomerRequestAfterConfirm": true}'::jsonb, 'Platform cancellation policy parameters'),
  ('refund_policy', '{"ownerDirectRefundRequired": true, "disputeWindowHours": 48}'::jsonb, 'Platform refund and dispute policy parameters'),
  ('review_eligibility_policy', '{"requireCompletedBooking": true, "allowOwnerResponse": true}'::jsonb, 'Rules governing customer reviews and owner responses'),
  ('listing_approval_policy', '{"requireAdminApprovalForNewTurf": true, "requireReapprovalOnSensitiveEdit": true}'::jsonb, 'Rules governing turf listing approval and sensitive edits'),
  ('notification_preferences', '{"inAppEnabled": true, "emailEnabled": false, "smsEnabled": false}'::jsonb, 'Platform-wide notification channel switches')
on conflict (key) do nothing;
