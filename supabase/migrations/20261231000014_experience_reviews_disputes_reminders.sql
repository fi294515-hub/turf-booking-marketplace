-- ============================================================================
-- Migration 0014: Phase 9 — Reviews, Moderation, Refunds, Disputes & Reminders
-- ============================================================================

-- 1. review_reports (prevents duplicate review reporting by the same user)
create table if not exists public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  reporter_id uuid not null references public.users(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint review_reports_unique_user unique (review_id, reporter_id)
);

create index if not exists review_reports_review_idx on public.review_reports (review_id, created_at desc);
create index if not exists review_reports_reporter_idx on public.review_reports (reporter_id);

alter table public.review_reports enable row level security;

drop policy if exists "review_reports_select" on public.review_reports;
create policy "review_reports_select"
  on public.review_reports for select
  to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists "review_reports_insert" on public.review_reports;
create policy "review_reports_insert"
  on public.review_reports for insert
  to authenticated
  with check (reporter_id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists "review_reports_delete" on public.review_reports;
create policy "review_reports_delete"
  on public.review_reports for delete
  to authenticated
  using ((select private.is_admin()));

-- 2. RPC: Customer submits a verified review for a completed booking
create or replace function public.engine_submit_review(
  p_customer_id uuid,
  p_booking_id uuid,
  p_rating smallint,
  p_comment text default null
)
returns table (
  review_id uuid,
  turf_id uuid,
  rating smallint,
  moderation_status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_booking record;
  v_turf_name text;
  v_review public.reviews%rowtype;
begin
  if p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5'
      using errcode = '22023';
  end if;

  select b.id, b.booking_reference, b.turf_id, b.owner_id, b.customer_id, b.status
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only review your own bookings'
      using errcode = '42501';
  end if;

  if v_booking.status <> 'completed' then
    raise exception 'Only completed bookings are eligible for reviews'
      using errcode = '22023';
  end if;

  select t.name into v_turf_name from public.turfs t where t.id = v_booking.turf_id;

  insert into public.reviews (
    booking_id,
    turf_id,
    customer_id,
    rating,
    comment,
    moderation_status
  )
  values (
    v_booking.id,
    v_booking.turf_id,
    p_customer_id,
    p_rating,
    nullif(trim(coalesce(p_comment, '')), ''),
    'published'
  )
  returning * into v_review;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_booking.owner_id,
    'new_review',
    'in_app',
    'New ' || p_rating::text || '-star review received',
    'A verified customer reviewed ' || coalesce(v_turf_name, 'your turf') || ' for booking ' || v_booking.booking_reference || '.',
    '/owner/reviews',
    jsonb_build_object('review_id', v_review.id, 'booking_id', v_booking.id, 'rating', p_rating),
    'sent'
  );

  return query
  select v_review.id, v_review.turf_id, v_review.rating, v_review.moderation_status;
end;
$$;

revoke all on function public.engine_submit_review(uuid, uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.engine_submit_review(uuid, uuid, smallint, text) to service_role;

-- 3. RPC: Owner responds to a review on their own turf
create or replace function public.engine_owner_respond_review(
  p_owner_id uuid,
  p_review_id uuid,
  p_response text
)
returns table (
  review_id uuid,
  owner_responded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_review record;
  v_now timestamptz := now();
begin
  if length(trim(coalesce(p_response, ''))) < 3 then
    raise exception 'Response must be at least 3 characters'
      using errcode = '22023';
  end if;

  select r.id, r.turf_id, r.customer_id, t.owner_id, t.name as turf_name
    into v_review
  from public.reviews r
  join public.turfs t on t.id = r.turf_id
  where r.id = p_review_id
  for update of r;

  if v_review.id is null then
    raise exception 'Review not found'
      using errcode = 'P0002';
  end if;

  if v_review.owner_id <> p_owner_id then
    raise exception 'Only the assigned turf owner can respond to this review'
      using errcode = '42501';
  end if;

  update public.reviews
  set
    owner_response = trim(p_response),
    owner_responded_at = v_now
  where id = p_review_id;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_review.customer_id,
    'review_owner_response',
    'in_app',
    'Turf owner responded to your review',
    coalesce(v_review.turf_name, 'The turf owner') || ' replied to your verified review.',
    '/account/bookings',
    jsonb_build_object('review_id', v_review.id),
    'sent'
  );

  return query select v_review.id, v_now;
end;
$$;

revoke all on function public.engine_owner_respond_review(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.engine_owner_respond_review(uuid, uuid, text) to service_role;

-- 4. RPC: Authenticated user reports a review (one report per user per review)
create or replace function public.engine_report_review(
  p_reporter_id uuid,
  p_review_id uuid,
  p_reason text
)
returns table (
  review_id uuid,
  report_count integer,
  moderation_status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_review public.reviews%rowtype;
  v_new_count integer;
  v_new_status text;
begin
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Provide a report reason of at least 5 characters'
      using errcode = '22023';
  end if;

  select * into v_review
  from public.reviews
  where id = p_review_id
  for update;

  if v_review.id is null then
    raise exception 'Review not found'
      using errcode = 'P0002';
  end if;

  insert into public.review_reports (review_id, reporter_id, reason)
  values (p_review_id, p_reporter_id, trim(p_reason));

  v_new_count := v_review.report_count + 1;
  v_new_status := case
    when v_review.moderation_status = 'published' then 'flagged'
    else v_review.moderation_status
  end;

  update public.reviews
  set
    report_count = v_new_count,
    moderation_status = v_new_status
  where id = p_review_id;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  select
    u.id,
    'review_reported',
    'in_app',
    'Review flagged for moderation',
    'A published review has been reported and flagged for administrator review.',
    '/admin/trust',
    jsonb_build_object('review_id', p_review_id, 'report_count', v_new_count),
    'sent'
  from public.users u
  where u.role = 'admin' and u.status = 'active';

  return query select p_review_id, v_new_count, v_new_status;
end;
$$;

revoke all on function public.engine_report_review(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.engine_report_review(uuid, uuid, text) to service_role;

-- 5. RPC: Admin moderates a review (triggers rating summary resync automatically)
create or replace function public.engine_admin_moderate_review(
  p_admin_id uuid,
  p_review_id uuid,
  p_moderation_status text
)
returns table (
  review_id uuid,
  moderation_status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_exists boolean;
begin
  if p_moderation_status not in ('published', 'flagged', 'hidden', 'removed') then
    raise exception 'Invalid moderation status'
      using errcode = '22023';
  end if;

  select exists(select 1 from public.reviews where id = p_review_id) into v_exists;
  if not v_exists then
    raise exception 'Review not found'
      using errcode = 'P0002';
  end if;

  update public.reviews
  set
    moderation_status = p_moderation_status,
    moderated_by = p_admin_id,
    moderated_at = now()
  where id = p_review_id;

  return query select p_review_id, p_moderation_status;
end;
$$;

revoke all on function public.engine_admin_moderate_review(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.engine_admin_moderate_review(uuid, uuid, text) to service_role;

-- 6. RPC: Customer submits a refund request
create or replace function public.engine_submit_refund_request(
  p_customer_id uuid,
  p_booking_id uuid,
  p_amount_bdt numeric,
  p_reason text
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
  v_booking record;
  v_cancel_id uuid;
  v_req public.refund_requests%rowtype;
begin
  if p_amount_bdt is null or p_amount_bdt <= 0 then
    raise exception 'Refund amount must be positive'
      using errcode = '22023';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Provide a refund reason of at least 10 characters'
      using errcode = '22023';
  end if;

  select b.id, b.booking_reference, b.customer_id, b.owner_id, b.price_snapshot_bdt, b.status, b.payment_status
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only request a refund for your own booking'
      using errcode = '42501';
  end if;

  if p_amount_bdt > v_booking.price_snapshot_bdt then
    raise exception 'Requested refund exceeds booking price snapshot'
      using errcode = '22023';
  end if;

  if v_booking.payment_status not in ('verified', 'cash_received', 'verification_pending', 'evidence_submitted') then
    raise exception 'Refund requests require a submitted or verified payment record'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.refund_requests rr
    where rr.booking_id = p_booking_id
      and rr.status in ('pending', 'approved')
  ) then
    raise exception 'An active refund request already exists for this booking'
      using errcode = '23505';
  end if;

  select cr.id into v_cancel_id
  from public.cancellation_requests cr
  where cr.booking_id = p_booking_id
  order by cr.created_at desc
  limit 1;

  insert into public.refund_requests (
    booking_id,
    cancellation_request_id,
    customer_id,
    amount_bdt,
    reason,
    status
  )
  values (
    p_booking_id,
    v_cancel_id,
    p_customer_id,
    round(p_amount_bdt, 2),
    trim(p_reason),
    'pending'
  )
  returning * into v_req;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_booking.owner_id,
    'refund_requested',
    'in_app',
    'Refund request for ' || v_booking.booking_reference,
    'Customer requested a refund of BDT ' || round(p_amount_bdt, 2)::text || ' subject to platform policy review.',
    '/owner/disputes',
    jsonb_build_object('refund_request_id', v_req.id, 'booking_id', p_booking_id),
    'sent'
  );

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  select
    u.id,
    'refund_requested',
    'in_app',
    'New refund request: ' || v_booking.booking_reference,
    'Customer submitted a refund request of BDT ' || round(p_amount_bdt, 2)::text || '.',
    '/admin/trust',
    jsonb_build_object('refund_request_id', v_req.id, 'booking_id', p_booking_id),
    'sent'
  from public.users u
  where u.role = 'admin' and u.status = 'active';

  return query select v_req.id, v_req.status;
end;
$$;

revoke all on function public.engine_submit_refund_request(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.engine_submit_refund_request(uuid, uuid, numeric, text) to service_role;

-- 7. RPC: Admin approves, rejects, or marks a refund request processed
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
begin
  if p_decision not in ('approved', 'rejected', 'processed') then
    raise exception 'Invalid refund decision'
      using errcode = '22023';
  end if;

  if length(trim(coalesce(p_resolution_notes, ''))) < 5 then
    raise exception 'Provide resolution notes of at least 5 characters'
      using errcode = '22023';
  end if;

  select rr.*, b.booking_reference, b.owner_id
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

revoke all on function public.engine_admin_decide_refund_request(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.engine_admin_decide_refund_request(uuid, uuid, text, text) to service_role;

-- 8. RPC: Customer opens a dispute for a booking
create or replace function public.engine_open_dispute(
  p_customer_id uuid,
  p_booking_id uuid,
  p_subject text,
  p_description text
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
begin
  if length(trim(coalesce(p_subject, ''))) < 5 or length(trim(coalesce(p_description, ''))) < 15 then
    raise exception 'Provide a clear dispute subject and detailed description'
      using errcode = '22023';
  end if;

  select b.id, b.booking_reference, b.customer_id, b.owner_id, b.status
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only open a dispute for your own booking'
      using errcode = '42501';
  end if;

  if exists (
    select 1 from public.disputes d
    where d.booking_id = p_booking_id
      and d.status in ('open', 'under_review')
  ) then
    raise exception 'An active dispute already exists for this booking'
      using errcode = '23505';
  end if;

  insert into public.disputes (
    booking_id,
    raised_by,
    against_user_id,
    subject,
    description,
    status
  )
  values (
    p_booking_id,
    p_customer_id,
    v_booking.owner_id,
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
      booking_id, from_status, to_status, changed_by, actor_role, reason
    )
    values (
      p_booking_id,
      v_booking.status,
      'disputed',
      p_customer_id,
      'customer',
      'Customer opened dispute: ' || trim(p_subject)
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
    jsonb_build_object('dispute_id', v_dispute.id, 'booking_id', p_booking_id),
    'sent'
  );

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  select
    u.id,
    'dispute_opened',
    'in_app',
    'New dispute: ' || v_booking.booking_reference,
    trim(p_subject),
    '/admin/trust',
    jsonb_build_object('dispute_id', v_dispute.id, 'booking_id', p_booking_id),
    'sent'
  from public.users u
  where u.role = 'admin' and u.status = 'active';

  return query select v_dispute.id, v_dispute.status;
end;
$$;

revoke all on function public.engine_open_dispute(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.engine_open_dispute(uuid, uuid, text, text) to service_role;

-- 9. RPC: Owner submits a response to a booking dispute
create or replace function public.engine_owner_respond_dispute(
  p_owner_id uuid,
  p_dispute_id uuid,
  p_owner_response text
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
  v_dispute record;
  v_next_status text;
begin
  if length(trim(coalesce(p_owner_response, ''))) < 10 then
    raise exception 'Provide a response of at least 10 characters'
      using errcode = '22023';
  end if;

  select d.*, b.booking_reference, b.owner_id, b.customer_id
    into v_dispute
  from public.disputes d
  join public.bookings b on b.id = d.booking_id
  where d.id = p_dispute_id
  for update of d;

  if v_dispute.id is null then
    raise exception 'Dispute not found'
      using errcode = 'P0002';
  end if;

  if v_dispute.owner_id <> p_owner_id then
    raise exception 'Only the assigned turf owner can respond to this dispute'
      using errcode = '42501';
  end if;

  if v_dispute.status in ('resolved', 'closed') then
    raise exception 'Closed disputes cannot be updated'
      using errcode = '22023';
  end if;

  v_next_status := case when v_dispute.status = 'open' then 'under_review' else v_dispute.status end;

  update public.disputes
  set
    owner_response = trim(p_owner_response),
    status = v_next_status
  where id = p_dispute_id;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_dispute.customer_id,
    'dispute_updated',
    'in_app',
    'Owner responded to dispute ' || v_dispute.booking_reference,
    'The turf owner submitted a response. Platform administrators are reviewing the case.',
    '/account/support',
    jsonb_build_object('dispute_id', p_dispute_id),
    'sent'
  );

  return query select p_dispute_id, v_next_status;
end;
$$;

revoke all on function public.engine_owner_respond_dispute(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.engine_owner_respond_dispute(uuid, uuid, text) to service_role;

-- 10. RPC: Admin updates/resolves/closes a dispute
create or replace function public.engine_admin_resolve_dispute(
  p_admin_id uuid,
  p_dispute_id uuid,
  p_status text,
  p_resolution text default null,
  p_internal_notes text default null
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
  v_dispute record;
begin
  if p_status not in ('under_review', 'resolved', 'closed') then
    raise exception 'Invalid dispute status'
      using errcode = '22023';
  end if;

  if p_status in ('resolved', 'closed') and length(trim(coalesce(p_resolution, ''))) < 10 then
    raise exception 'Provide a resolution summary of at least 10 characters'
      using errcode = '22023';
  end if;

  select d.*, b.booking_reference, b.owner_id, b.customer_id
    into v_dispute
  from public.disputes d
  join public.bookings b on b.id = d.booking_id
  where d.id = p_dispute_id
  for update of d;

  if v_dispute.id is null then
    raise exception 'Dispute not found'
      using errcode = 'P0002';
  end if;

  update public.disputes
  set
    status = p_status,
    assigned_admin_id = coalesce(assigned_admin_id, p_admin_id),
    resolution = coalesce(nullif(trim(coalesce(p_resolution, '')), ''), resolution),
    internal_notes = coalesce(nullif(trim(coalesce(p_internal_notes, '')), ''), internal_notes),
    resolved_by = case when p_status in ('resolved', 'closed') then p_admin_id else resolved_by end,
    resolved_at = case when p_status in ('resolved', 'closed') then now() else resolved_at end
  where id = p_dispute_id;

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_dispute.customer_id,
    'dispute_updated',
    'in_app',
    'Dispute ' || replace(p_status, '_', ' ') || ': ' || v_dispute.booking_reference,
    coalesce(nullif(trim(coalesce(p_resolution, '')), ''), 'Your dispute is currently under administrator review.'),
    '/account/support',
    jsonb_build_object('dispute_id', p_dispute_id, 'status', p_status),
    'sent'
  );

  insert into public.notifications (
    user_id, event_type, channel, title, body, action_url, metadata, delivery_status
  )
  values (
    v_dispute.owner_id,
    'dispute_updated',
    'in_app',
    'Dispute ' || replace(p_status, '_', ' ') || ': ' || v_dispute.booking_reference,
    coalesce(nullif(trim(coalesce(p_resolution, '')), ''), 'Administrator updated the dispute status.'),
    '/owner/disputes',
    jsonb_build_object('dispute_id', p_dispute_id, 'status', p_status),
    'sent'
  );

  return query select p_dispute_id, p_status;
end;
$$;

revoke all on function public.engine_admin_resolve_dispute(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.engine_admin_resolve_dispute(uuid, uuid, text, text, text) to service_role;

-- 11. RPC: Idempotent upcoming booking reminder sweep (default next 120 minutes)
create or replace function public.engine_send_upcoming_booking_reminders(
  p_window_minutes integer default 120
)
returns table (
  booking_id uuid,
  booking_reference text,
  turf_name text,
  slot_start timestamptz,
  customer_id uuid,
  customer_email text,
  customer_phone text,
  owner_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := now();
  v_window_end timestamptz := v_now + make_interval(mins => greatest(15, least(p_window_minutes, 1440)));
  v_rec record;
begin
  for v_rec in
    select
      b.id,
      b.booking_reference,
      t.name as turf_name,
      b.slot_start,
      b.customer_id,
      u.email as customer_email,
      u.phone as customer_phone,
      b.owner_id
    from public.bookings b
    join public.turfs t on t.id = b.turf_id
    join public.users u on u.id = b.customer_id
    where b.status = 'confirmed'
      and b.slot_start > v_now
      and b.slot_start <= v_window_end
      and not exists (
        select 1
        from public.notifications n
        where n.user_id = b.customer_id
          and n.event_type = 'booking_upcoming_reminder'
          and n.metadata ->> 'booking_id' = b.id::text
      )
  loop
    insert into public.notifications (
      user_id, event_type, channel, title, body, action_url, metadata, delivery_status
    )
    values (
      v_rec.customer_id,
      'booking_upcoming_reminder',
      'in_app',
      'Upcoming match reminder: ' || v_rec.turf_name,
      'Your confirmed booking ' || v_rec.booking_reference || ' starts soon. Please arrive 10 minutes early.',
      '/account/bookings',
      jsonb_build_object('booking_id', v_rec.id, 'booking_reference', v_rec.booking_reference),
      'sent'
    );

    insert into public.notifications (
      user_id, event_type, channel, title, body, action_url, metadata, delivery_status
    )
    values (
      v_rec.owner_id,
      'booking_upcoming_reminder',
      'in_app',
      'Upcoming confirmed session: ' || v_rec.booking_reference,
      'Confirmed session at ' || v_rec.turf_name || ' begins within the next ' || p_window_minutes::text || ' minutes.',
      '/owner/bookings',
      jsonb_build_object('booking_id', v_rec.id, 'booking_reference', v_rec.booking_reference),
      'sent'
    );

    booking_id := v_rec.id;
    booking_reference := v_rec.booking_reference;
    turf_name := v_rec.turf_name;
    slot_start := v_rec.slot_start;
    customer_id := v_rec.customer_id;
    customer_email := v_rec.customer_email;
    customer_phone := v_rec.customer_phone;
    owner_id := v_rec.owner_id;
    return next;
  end loop;
end;
$$;

revoke all on function public.engine_send_upcoming_booking_reminders(integer) from public, anon, authenticated;
grant execute on function public.engine_send_upcoming_booking_reminders(integer) to service_role;
