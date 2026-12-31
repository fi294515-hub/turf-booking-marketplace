-- ============================================================================
-- Migration 0015: Fix engine_open_dispute booking_status_history columns
-- ============================================================================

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
      booking_id, from_status, to_status, changed_by, reason, metadata
    )
    values (
      p_booking_id,
      v_booking.status,
      'disputed',
      p_customer_id,
      'Customer opened dispute: ' || trim(p_subject),
      jsonb_build_object('dispute_id', v_dispute.id, 'actor_role', 'customer')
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
