-- ============================================================================
-- Migration 0019: Administrator Account Takeover Hardening (#2) &
--                 Booking Expiration / Payment Verification Race Hardening (#3)
-- ============================================================================

-- ============================================================================
-- PART 1: ADMINISTRATOR GOVERNANCE, BOOTSTRAP LOCK, LAST-ADMIN PROTECTION,
--         TWO-PERSON APPROVALS & IMMUTABLE ROLE-CHANGE AUDITING
-- ============================================================================

-- 1.1 Seed security governance platform settings (idempotent)
insert into public.platform_settings (key, value, description)
values (
  'admin_bootstrap_completed',
  to_jsonb(exists (
    select 1 from public.users where role = 'admin' and status = 'active'
  )),
  'Locks the one-time SQL admin bootstrap pathway once at least one active administrator exists'
)
on conflict (key) do update
  set value = case
    when exists (select 1 from public.users where role = 'admin' and status = 'active')
      then 'true'::jsonb
    else public.platform_settings.value
  end;

insert into public.platform_settings (key, value, description)
values (
  'admin_security_policy',
  '{"requireMfa": true, "recentAuthMaxAgeMinutes": 15, "requireTwoPersonApproval": true}'::jsonb,
  'Mandatory MFA (AAL2), step-up re-authentication window, and dual-approval policy for administrators'
)
on conflict (key) do nothing;

insert into public.platform_settings (key, value, description)
values (
  'security_contact_email',
  coalesce(
    (
      select to_jsonb(u.email)
      from public.users u
      where u.role = 'admin' and u.status = 'active'
      order by u.created_at asc
      limit 1
    ),
    '""'::jsonb
  ),
  'Security contact email notified whenever any administrator role or privilege changes'
)
on conflict (key) do nothing;

-- 1.2 Two-person administrator approval requests table
create table if not exists public.admin_approval_requests (
  id uuid primary key default gen_random_uuid(),
  action_type text not null
    check (action_type in (
      'promote_admin',
      'demote_admin',
      'suspend_admin',
      'reactivate_admin',
      'update_security_policy',
      'update_commission_policy'
    )),
  target_user_id uuid references public.users(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  reason text not null check (length(trim(reason)) >= 10),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  requested_by uuid not null references public.users(id) on delete restrict,
  approved_by uuid references public.users(id) on delete restrict,
  reviewed_at timestamptz,
  review_notes text,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  executed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_approval_distinct_actors_chk
    check (approved_by is null or approved_by <> requested_by)
);

create index if not exists admin_approval_requests_status_idx
  on public.admin_approval_requests (status, created_at desc);
create index if not exists admin_approval_requests_requested_by_idx
  on public.admin_approval_requests (requested_by);
create index if not exists admin_approval_requests_approved_by_idx
  on public.admin_approval_requests (approved_by) where approved_by is not null;
create index if not exists admin_approval_requests_target_user_idx
  on public.admin_approval_requests (target_user_id) where target_user_id is not null;

drop trigger if exists admin_approval_requests_set_updated_at on public.admin_approval_requests;
create trigger admin_approval_requests_set_updated_at
  before update on public.admin_approval_requests
  for each row execute function private.set_updated_at();

alter table public.admin_approval_requests enable row level security;

drop policy if exists "admin_approval_requests_admin_select" on public.admin_approval_requests;
create policy "admin_approval_requests_admin_select"
  on public.admin_approval_requests for select
  to authenticated
  using ((select private.is_admin()));

-- 1.3 Database-level guard on public.users:
--     a) Prevents removing, demoting, or suspending the last active administrator
--     b) Permanently locks raw SQL admin promotion/modification after one-time bootstrap
--        unless executed through the authorized governance RPC (`app.admin_governance_authorized = 'true'`)
create or replace function private.guard_admin_governance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_authorized boolean := coalesce(current_setting('app.admin_governance_authorized', true), '') = 'true';
  v_bootstrap_done boolean := false;
  v_active_admins integer := 0;
  v_remaining_admins integer := 0;
  v_setting_val jsonb;
begin
  -- Serialize all admin privilege checks transactionally to prevent race-condition bypasses
  if (tg_op = 'DELETE' and old.role = 'admin')
     or (tg_op = 'INSERT' and new.role = 'admin')
     or (tg_op = 'UPDATE' and (old.role = 'admin' or new.role = 'admin')) then
    perform pg_advisory_xact_lock(hashtext('public.users.admin_governance'));
  else
    return coalesce(new, old);
  end if;

  -- Protect against removing, demoting, or suspending the last active administrator
  if (tg_op = 'DELETE' and old.role = 'admin' and old.status = 'active')
     or (
       tg_op = 'UPDATE'
       and old.role = 'admin'
       and old.status = 'active'
       and (new.role <> 'admin' or new.status <> 'active')
     ) then
    select count(*)::integer into v_remaining_admins
    from public.users
    where role = 'admin'
      and status = 'active'
      and id <> old.id;

    if v_remaining_admins = 0 then
      raise exception 'Cannot remove, demote, or suspend the last active platform administrator'
        using errcode = '22023';
    end if;
  end if;

  -- If invoked via authorized governance RPC, allow after last-admin check
  if v_authorized then
    return coalesce(new, old);
  end if;

  -- For non-RPC mutations touching an admin role/status:
  -- Allow ONLY the one-time initial bootstrap when 0 active admins exist and bootstrap is not locked.
  if tg_op in ('INSERT', 'UPDATE')
     and new.role = 'admin'
     and new.status = 'active'
     and (tg_op = 'INSERT' or old.role <> 'admin') then

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'admin_bootstrap_completed';

    v_bootstrap_done := coalesce((v_setting_val #>> '{}') = 'true', false);

    select count(*)::integer into v_active_admins
    from public.users
    where role = 'admin'
      and status = 'active'
      and (tg_op = 'INSERT' or id <> old.id);

    if not v_bootstrap_done and v_active_admins = 0 then
      -- Permanently lock the one-time bootstrap pathway immediately
      insert into public.platform_settings (key, value, description)
      values (
        'admin_bootstrap_completed',
        'true'::jsonb,
        'Locks the one-time SQL admin bootstrap pathway once at least one active administrator exists'
      )
      on conflict (key) do update set value = 'true'::jsonb, updated_at = now();

      return new;
    end if;

    raise exception 'Direct admin promotion is locked after one-time bootstrap. Use the two-person administrator approval workflow.'
      using errcode = '42501';
  end if;

  -- Block unauthorized demotion, suspension, reactivation, or deletion of admin accounts outside governance RPC
  if tg_op = 'DELETE' and old.role = 'admin' then
    raise exception 'Direct deletion of administrator accounts is prohibited. Use the two-person administrator approval workflow.'
      using errcode = '42501';
  end if;

  if tg_op = 'UPDATE'
     and old.role = 'admin'
     and (new.role is distinct from old.role or new.status is distinct from old.status) then
    raise exception 'Direct modification of administrator role or status is prohibited. Use the two-person administrator approval workflow.'
      using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$$;

revoke execute on function private.guard_admin_governance() from public, anon, authenticated;

drop trigger if exists users_guard_admin_governance on public.users;
create trigger users_guard_admin_governance
  before insert or update or delete on public.users
  for each row execute function private.guard_admin_governance();

-- 1.4 Automatic immutable audit logging & in-app security alert whenever any user role/status changes
create or replace function private.audit_user_privilege_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_admin record;
  v_is_admin_change boolean;
begin
  if new.role is not distinct from old.role and new.status is not distinct from old.status then
    return new;
  end if;

  v_is_admin_change := (old.role = 'admin' or new.role = 'admin');
  begin
    v_actor_id := nullif(current_setting('app.governance_actor_id', true), '')::uuid;
  exception when others then
    v_actor_id := null;
  end;

  insert into public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    before_state,
    after_state,
    reason
  ) values (
    v_actor_id,
    case when v_actor_id is not null then 'admin'::public.user_role else null end,
    case
      when v_is_admin_change then 'security.admin_privilege_changed'
      else 'security.user_privilege_changed'
    end,
    'users',
    new.id,
    jsonb_build_object('email', old.email, 'role', old.role, 'status', old.status),
    jsonb_build_object('email', new.email, 'role', new.role, 'status', new.status),
    'Automatic immutable privilege change audit trigger'
  );

  -- Notify every active administrator in-app whenever an administrator role/status changes
  if v_is_admin_change then
    for v_admin in
      select id from public.users where role = 'admin' and status = 'active'
    loop
      insert into public.notifications (
        user_id, event_type, channel, title, body, action_url, metadata, delivery_status
      ) values (
        v_admin.id,
        'security.admin_role_changed',
        'in_app',
        'Security Alert: Administrator Privilege Changed',
        format(
          'Account %s changed from role=%s/status=%s to role=%s/status=%s.',
          new.email, old.role, old.status, new.role, new.status
        ),
        '/admin/security',
        jsonb_build_object(
          'target_user_id', new.id,
          'target_email', new.email,
          'old_role', old.role,
          'new_role', new.role,
          'old_status', old.status,
          'new_status', new.status
        ),
        'sent'
      );
    end loop;
  end if;

  return new;
end;
$$;

revoke execute on function private.audit_user_privilege_changes() from public, anon, authenticated;

drop trigger if exists users_audit_privilege_changes on public.users;
create trigger users_audit_privilege_changes
  after update of role, status on public.users
  for each row execute function private.audit_user_privilege_changes();

-- 1.5 Transactional RPC: Create high-risk admin governance approval request
--     (Supports single-admin bootstrap of the 2nd co-admin ONLY when active_admin_count = 1
--      so two-person governance can be established; once >= 2 active admins exist, all
--      high-risk actions strictly require approval by a second distinct active admin.)
create or replace function public.engine_create_admin_approval_request(
  p_actor_id uuid,
  p_action_type text,
  p_target_user_id uuid,
  p_payload jsonb,
  p_reason text
)
returns table (
  request_id uuid,
  status text,
  auto_executed boolean,
  target_email text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_actor record;
  v_target record;
  v_active_admins integer := 0;
  v_req_id uuid;
  v_other_admin record;
  v_clean_reason text;
begin
  perform pg_advisory_xact_lock(hashtext('public.users.admin_governance'));

  v_clean_reason := trim(coalesce(p_reason, ''));
  if length(v_clean_reason) < 10 then
    raise exception 'Provide a detailed justification of at least 10 characters'
      using errcode = '22023';
  end if;

  select u.id, u.email, u.role, u.status into v_actor
  from public.users u
  where u.id = p_actor_id;

  if v_actor.id is null or v_actor.role <> 'admin' or v_actor.status <> 'active' then
    raise exception 'Only an active platform administrator can create governance requests'
      using errcode = '42501';
  end if;

  if p_action_type not in (
    'promote_admin',
    'demote_admin',
    'suspend_admin',
    'reactivate_admin',
    'update_security_policy',
    'update_commission_policy'
  ) then
    raise exception 'Unsupported governance action type: %', p_action_type
      using errcode = '22023';
  end if;

  select count(*)::integer into v_active_admins
  from public.users
  where role = 'admin' and status = 'active';

  if p_action_type in ('promote_admin', 'demote_admin', 'suspend_admin', 'reactivate_admin') then
    if p_target_user_id is null then
      raise exception 'Target user ID is required for %', p_action_type using errcode = '22023';
    end if;

    select u.id, u.email, u.role, u.status into v_target
    from public.users u
    where u.id = p_target_user_id
    for update;

    if v_target.id is null then
      raise exception 'Target user account not found' using errcode = 'P0002';
    end if;

    if p_action_type = 'promote_admin' then
      if v_target.role = 'admin' then
        raise exception 'Target user is already an administrator' using errcode = '22023';
      end if;
      if v_target.status <> 'active' then
        raise exception 'Cannot promote a suspended user to administrator' using errcode = '22023';
      end if;
    elsif p_action_type = 'demote_admin' then
      if v_target.role <> 'admin' then
        raise exception 'Target user is not an administrator' using errcode = '22023';
      end if;
      if v_target.id = p_actor_id then
        raise exception 'Administrators cannot demote themselves directly' using errcode = '22023';
      end if;
      if v_active_admins <= 1 then
        raise exception 'Cannot demote the last active platform administrator' using errcode = '22023';
      end if;
    elsif p_action_type = 'suspend_admin' then
      if v_target.role <> 'admin' or v_target.status <> 'active' then
        raise exception 'Target user is not an active administrator' using errcode = '22023';
      end if;
      if v_target.id = p_actor_id then
        raise exception 'Administrators cannot suspend their own account' using errcode = '22023';
      end if;
      if v_active_admins <= 1 then
        raise exception 'Cannot suspend the last active platform administrator' using errcode = '22023';
      end if;
    elsif p_action_type = 'reactivate_admin' then
      if v_target.role <> 'admin' or v_target.status <> 'suspended' then
        raise exception 'Target user is not a suspended administrator' using errcode = '22023';
      end if;
    end if;
  end if;

  -- Bootstrap co-admin path: when exactly 1 active admin exists, promoting a 2nd admin
  -- executes under strict MFA + step-up auth so two-person approval can operate going forward.
  if p_action_type = 'promote_admin' and v_active_admins = 1 then
    insert into public.admin_approval_requests (
      action_type, target_user_id, payload, reason, status,
      requested_by, reviewed_at, review_notes, executed_at
    ) values (
      p_action_type,
      p_target_user_id,
      coalesce(p_payload, '{}'::jsonb),
      v_clean_reason,
      'approved',
      p_actor_id,
      now(),
      'Co-admin bootstrap executed while active_admin_count = 1 to enable two-person governance',
      now()
    )
    returning id into v_req_id;

    perform set_config('app.admin_governance_authorized', 'true', true);
    perform set_config('app.governance_actor_id', p_actor_id::text, true);

    update public.users
    set role = 'admin', status = 'active'
    where id = p_target_user_id;

    insert into public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, after_state, reason
    ) values (
      p_actor_id,
      'admin',
      'admin.co_admin_bootstrapped',
      'admin_approval_requests',
      v_req_id,
      jsonb_build_object('target_user_id', p_target_user_id, 'target_email', v_target.email),
      v_clean_reason
    );

    return query select v_req_id, 'approved'::text, true, v_target.email;
    return;
  end if;

  -- Standard two-person approval path (requires a second distinct active admin to approve)
  insert into public.admin_approval_requests (
    action_type, target_user_id, payload, reason, status, requested_by
  ) values (
    p_action_type,
    p_target_user_id,
    coalesce(p_payload, '{}'::jsonb),
    v_clean_reason,
    'pending',
    p_actor_id
  )
  returning id into v_req_id;

  insert into public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, after_state, reason
  ) values (
    p_actor_id,
    'admin',
    'admin.approval_requested',
    'admin_approval_requests',
    v_req_id,
    jsonb_build_object(
      'action_type', p_action_type,
      'target_user_id', p_target_user_id,
      'payload', coalesce(p_payload, '{}'::jsonb)
    ),
    v_clean_reason
  );

  for v_other_admin in
    select id from public.users
    where role = 'admin' and status = 'active' and id <> p_actor_id
  loop
    insert into public.notifications (
      user_id, event_type, channel, title, body, action_url, delivery_status
    ) values (
      v_other_admin.id,
      'security.approval_required',
      'in_app',
      'Two-Person Admin Approval Required',
      format(
        '%s requested high-risk action "%s" (%s). Review and approve or reject in Security & Approvals.',
        v_actor.email, p_action_type, v_clean_reason
      ),
      '/admin/security',
      'sent'
    );
  end loop;

  return query select v_req_id, 'pending'::text, false, coalesce(v_target.email, null::text);
end;
$$;

-- 1.6 Transactional RPC: Second-admin approval or rejection of a pending governance request
create or replace function public.engine_decide_admin_approval_request(
  p_approver_id uuid,
  p_request_id uuid,
  p_decision text,
  p_notes text default null
)
returns table (
  request_id uuid,
  action_type text,
  status text,
  target_user_id uuid,
  target_email text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_approver record;
  v_req record;
  v_target record;
  v_next_role public.user_role;
  v_clean_notes text;
  v_setting_key text;
  v_setting_val jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('public.users.admin_governance'));

  v_clean_notes := nullif(trim(coalesce(p_notes, '')), '');

  select u.id, u.email, u.role, u.status into v_approver
  from public.users u
  where u.id = p_approver_id;

  if v_approver.id is null or v_approver.role <> 'admin' or v_approver.status <> 'active' then
    raise exception 'Only an active administrator can decide governance requests'
      using errcode = '42501';
  end if;

  select * into v_req
  from public.admin_approval_requests r
  where r.id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Admin approval request not found' using errcode = 'P0002';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Approval request is already %', v_req.status using errcode = '22023';
  end if;

  if v_req.expires_at <= now() then
    update public.admin_approval_requests
    set status = 'expired'
    where id = v_req.id;
    raise exception 'This approval request has expired' using errcode = '22023';
  end if;

  if p_decision = 'cancel' then
    if v_req.requested_by <> p_approver_id then
      raise exception 'Only the requesting administrator can cancel a pending request'
        using errcode = '42501';
    end if;

    update public.admin_approval_requests
    set status = 'cancelled',
        reviewed_at = now(),
        review_notes = coalesce(v_clean_notes, 'Cancelled by requester')
    where id = v_req.id;

    insert into public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, reason
    ) values (
      p_approver_id, 'admin', 'admin.approval_cancelled', 'admin_approval_requests', v_req.id,
      coalesce(v_clean_notes, 'Cancelled by requesting administrator')
    );

    return query select v_req.id, v_req.action_type, 'cancelled'::text, v_req.target_user_id, null::text;
    return;
  end if;

  -- Strictly enforce two-person separation of duties (requester CANNOT self-approve or reject)
  if v_req.requested_by = p_approver_id then
    raise exception 'Two-person approval violation: a second distinct administrator must review this request'
      using errcode = '42501';
  end if;

  if v_req.target_user_id is not null then
    select u.id, u.email, u.role, u.status into v_target
    from public.users u
    where u.id = v_req.target_user_id
    for update;
  end if;

  if p_decision = 'reject' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Provide a rejection note of at least 5 characters' using errcode = '22023';
    end if;

    update public.admin_approval_requests
    set status = 'rejected',
        approved_by = p_approver_id,
        reviewed_at = now(),
        review_notes = v_clean_notes
    where id = v_req.id;

    insert into public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, after_state, reason
    ) values (
      p_approver_id,
      'admin',
      'admin.approval_rejected',
      'admin_approval_requests',
      v_req.id,
      jsonb_build_object('action_type', v_req.action_type, 'target_user_id', v_req.target_user_id),
      v_clean_notes
    );

    return query select v_req.id, v_req.action_type, 'rejected'::text, v_req.target_user_id, v_target.email;
    return;
  elsif p_decision = 'approve' then
    perform set_config('app.admin_governance_authorized', 'true', true);
    perform set_config('app.governance_actor_id', p_approver_id::text, true);

    if v_req.action_type = 'promote_admin' then
      if v_target.id is null then
        raise exception 'Target user not found' using errcode = 'P0002';
      end if;
      update public.users
      set role = 'admin', status = 'active'
      where id = v_target.id;

    elsif v_req.action_type = 'demote_admin' then
      if v_target.id is null then
        raise exception 'Target user not found' using errcode = 'P0002';
      end if;
      v_next_role := coalesce(
        nullif(v_req.payload ->> 'newRole', '')::public.user_role,
        'customer'::public.user_role
      );
      if v_next_role = 'admin' then
        raise exception 'Demotion target role must be customer or owner' using errcode = '22023';
      end if;
      update public.users
      set role = v_next_role
      where id = v_target.id;

    elsif v_req.action_type = 'suspend_admin' then
      if v_target.id is null then
        raise exception 'Target user not found' using errcode = 'P0002';
      end if;
      update public.users
      set status = 'suspended',
          suspended_at = now(),
          suspended_reason = v_req.reason
      where id = v_target.id;

    elsif v_req.action_type = 'reactivate_admin' then
      if v_target.id is null then
        raise exception 'Target user not found' using errcode = 'P0002';
      end if;
      update public.users
      set status = 'active',
          suspended_at = null,
          suspended_reason = null
      where id = v_target.id;

    elsif v_req.action_type in ('update_security_policy', 'update_commission_policy') then
      v_setting_key := v_req.payload ->> 'key';
      v_setting_val := v_req.payload -> 'value';
      if v_setting_key is null or v_setting_val is null then
        raise exception 'Policy approval payload must include key and value' using errcode = '22023';
      end if;
      update public.platform_settings
      set value = v_setting_val,
          updated_by = p_approver_id,
          updated_at = now()
      where key = v_setting_key;
    end if;

    update public.admin_approval_requests
    set status = 'approved',
        approved_by = p_approver_id,
        reviewed_at = now(),
        review_notes = coalesce(v_clean_notes, 'Approved by second administrator'),
        executed_at = now()
    where id = v_req.id;

    insert into public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, after_state, reason
    ) values (
      p_approver_id,
      'admin',
      'admin.approval_executed',
      'admin_approval_requests',
      v_req.id,
      jsonb_build_object(
        'action_type', v_req.action_type,
        'requested_by', v_req.requested_by,
        'approved_by', p_approver_id,
        'target_user_id', v_req.target_user_id,
        'payload', v_req.payload
      ),
      coalesce(v_clean_notes, v_req.reason)
    );

    return query select v_req.id, v_req.action_type, 'approved'::text, v_req.target_user_id, v_target.email;
    return;
  else
    raise exception 'Unsupported approval decision: %', p_decision using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.engine_create_admin_approval_request(uuid, text, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.engine_decide_admin_approval_request(uuid, uuid, text, text) from public, anon, authenticated;

grant execute on function public.engine_create_admin_approval_request(uuid, text, uuid, jsonb, text) to service_role;
grant execute on function public.engine_decide_admin_approval_request(uuid, uuid, text, text) to service_role;


-- ============================================================================
-- PART 2: BOOKING EXPIRATION & PAYMENT VERIFICATION RACE-CONDITION HARDENING
-- ============================================================================

-- 2.1 Idempotent, row-locked expiration sweep (`ORDER BY id FOR UPDATE SKIP LOCKED`)
--     Also marks any unverified customer_payments on expired bookings as rejected
--     with immutable payment_verification_history so stale payments can never be verified.
create or replace function public.engine_expire_overdue_bookings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_row record;
  v_pay record;
  v_count integer := 0;
  v_reason text;
  v_updated integer;
begin
  for v_row in
    select id, booking_reference, customer_id, owner_id, status, payment_status
    from public.bookings
    where (
      status = 'pending_owner_approval'
      and owner_response_deadline_at is not null
      and owner_response_deadline_at <= now()
    )
    or (
      status = 'accepted_awaiting_payment'
      and payment_deadline_at is not null
      and payment_deadline_at <= now()
    )
    or (
      status = 'payment_verification_pending'
      and payment_status <> 'cash_pending'
      and slot_start <= now()
    )
    order by id asc
    for update skip locked
  loop
    v_reason := case
      when v_row.status = 'pending_owner_approval'
        then 'Expired automatically: owner response deadline passed'
      when v_row.status = 'accepted_awaiting_payment'
        then 'Expired automatically: customer payment deadline passed'
      else 'Expired automatically: payment remained unverified past session kickoff'
    end;

    -- Idempotent guarded update (never transitions an already expired/confirmed row twice)
    update public.bookings
    set status = 'expired'
    where id = v_row.id
      and status = v_row.status;

    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      continue;
    end if;

    -- Close out any pending unverified payment submissions attached to this expired booking
    for v_pay in
      select id, status
      from public.customer_payments
      where booking_id = v_row.id
        and status in ('evidence_submitted', 'verification_pending')
      order by id asc
      for update
    loop
      update public.customer_payments
      set status = 'rejected',
          rejection_reason = 'Booking expired before payment verification completed'
      where id = v_pay.id;

      insert into public.payment_verification_history (
        customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
      ) values (
        v_pay.id,
        v_row.id,
        'expired_before_verification',
        v_pay.status,
        'rejected',
        null,
        v_reason
      );
    end loop;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason, metadata
    ) values (
      v_row.id,
      v_row.status,
      'expired',
      null,
      v_reason,
      jsonb_build_object('automated', true, 'idempotent_sweep', true)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values
      (
        v_row.customer_id,
        'booking.expired',
        'in_app',
        'Booking Request Expired',
        format('Booking %s expired (%s). The slot hold has been released.', v_row.booking_reference, v_reason),
        '/account/bookings',
        'sent'
      ),
      (
        v_row.owner_id,
        'booking.expired',
        'in_app',
        'Booking Hold Expired',
        format('Booking %s expired (%s). The slot is open again.', v_row.booking_reference, v_reason),
        '/owner/bookings',
        'sent'
      );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 2.2 Hardened customer payment submission (locks booking row FOR UPDATE, checks deadline & kickoff)
create or replace function public.engine_submit_customer_payment(
  p_customer_id uuid,
  p_booking_id uuid,
  p_payment_method public.payment_method,
  p_amount_bdt numeric(12,2),
  p_transaction_reference text default null,
  p_paid_at timestamptz default null,
  p_evidence_storage_path text default null
)
returns table (
  payment_id uuid,
  booking_id uuid,
  booking_status public.booking_status,
  payment_status public.payment_status
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_booking record;
  v_cash_enabled boolean := false;
  v_allow_cash_confirm boolean := false;
  v_setting_val jsonb;
  v_confirm_policy jsonb;
  v_new_payment_id uuid;
  v_next_booking_status public.booking_status;
  v_next_payment_status public.payment_status;
  v_tx_ref text;
begin
  select b.id, b.booking_reference, b.customer_id, b.owner_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.payment_deadline_at,
         b.slot_start, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  if v_booking.customer_id <> p_customer_id then
    raise exception 'You can only submit payment for your own booking' using errcode = '42501';
  end if;

  if v_booking.status not in ('accepted_awaiting_payment', 'payment_verification_pending') then
    raise exception 'Payment cannot be submitted while booking is in status %', v_booking.status
      using errcode = '22023';
  end if;

  if v_booking.slot_start <= now() then
    raise exception 'Cannot submit payment after the scheduled session start time has passed'
      using errcode = '22023';
  end if;

  if v_booking.payment_deadline_at is not null
     and v_booking.payment_deadline_at <= now()
     and v_booking.status = 'accepted_awaiting_payment' then
    raise exception 'Payment deadline for this booking has expired and the hold can no longer accept payment'
      using errcode = '22023';
  end if;

  if p_amount_bdt < v_booking.price_snapshot_bdt then
    raise exception 'Submitted payment amount (৳%) is less than booking price snapshot (৳%)',
      p_amount_bdt, v_booking.price_snapshot_bdt
      using errcode = '22023';
  end if;

  v_tx_ref := nullif(trim(coalesce(p_transaction_reference, '')), '');

  if p_payment_method = 'cash_at_venue' then
    if v_booking.payment_status = 'cash_pending' then
      raise exception 'A cash-at-venue payment record is already pending for this booking'
        using errcode = '23505';
    end if;

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'cash_at_venue_enabled';

    if v_setting_val is not null then
      v_cash_enabled := (v_setting_val #>> '{}') = 'true';
    end if;

    if not v_cash_enabled then
      raise exception 'Cash at venue payment is currently disabled by platform policy'
        using errcode = '22023';
    end if;

    select ps.value into v_confirm_policy
    from public.platform_settings ps
    where ps.key = 'booking_confirmation_policy';

    if v_confirm_policy is not null and (v_confirm_policy ->> 'allowCashConfirmationWithoutPrepay') = 'true' then
      v_allow_cash_confirm := true;
    end if;

    v_next_payment_status := 'cash_pending';
    v_next_booking_status := case
      when v_allow_cash_confirm then 'confirmed'::public.booking_status
      else 'payment_verification_pending'::public.booking_status
    end;
  else
    if v_tx_ref is null then
      raise exception 'Transaction reference is required for % payments', p_payment_method
        using errcode = '22023';
    end if;

    v_next_payment_status := 'verification_pending';
    v_next_booking_status := 'payment_verification_pending';
  end if;

  insert into public.customer_payments (
    booking_id,
    customer_id,
    owner_id,
    payment_method,
    amount_bdt,
    transaction_reference,
    paid_at,
    evidence_storage_path,
    status
  ) values (
    v_booking.id,
    v_booking.customer_id,
    v_booking.owner_id,
    p_payment_method,
    p_amount_bdt,
    v_tx_ref,
    coalesce(p_paid_at, now()),
    nullif(trim(coalesce(p_evidence_storage_path, '')), ''),
    v_next_payment_status
  )
  returning id into v_new_payment_id;

  insert into public.payment_verification_history (
    customer_payment_id,
    booking_id,
    action,
    from_status,
    to_status,
    acted_by,
    notes
  ) values (
    v_new_payment_id,
    v_booking.id,
    'submitted',
    v_booking.payment_status,
    v_next_payment_status,
    p_customer_id,
    case
      when p_payment_method = 'cash_at_venue' then 'Customer selected cash at venue (pending collection)'
      else format('Submitted %s reference %s', p_payment_method, coalesce(v_tx_ref, 'N/A'))
    end
  );

  update public.bookings
  set status = v_next_booking_status,
      payment_status = v_next_payment_status,
      confirmed_at = case
        when v_next_booking_status = 'confirmed' and confirmed_at is null then now()
        else confirmed_at
      end
  where id = v_booking.id;

  if v_booking.status <> v_next_booking_status then
    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason, metadata
    ) values (
      v_booking.id,
      v_booking.status,
      v_next_booking_status,
      p_customer_id,
      'Customer submitted payment record',
      jsonb_build_object('customer_payment_id', v_new_payment_id, 'payment_method', p_payment_method)
    );
  end if;

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values (
    v_booking.owner_id,
    'payment.submitted',
    'in_app',
    'Customer Payment Submitted',
    format('Payment record for %s (%s, ৳%s via %s) requires your verification.', v_booking.booking_reference, v_booking.turf_name, p_amount_bdt, p_payment_method),
    '/owner/payments',
    'sent'
  );

  return query select v_new_payment_id, v_booking.id, v_next_booking_status, v_next_payment_status;
end;
$$;

-- 2.3 Race-safe owner/admin payment verification RPC:
--     * Locks bookings row FIRST (`FOR UPDATE`) to serialize cleanly with expiration sweeps
--     * Locks customer_payments row SECOND (`FOR UPDATE`)
--     * Checks current booking status, payment_deadline_at, and slot_start INSIDE transaction
--     * Rejects late verification and NEVER silently resurrects an expired/released reservation
create or replace function public.engine_owner_verify_payment(
  p_actor_id uuid,
  p_actor_role public.user_role,
  p_payment_id uuid,
  p_action text,
  p_notes text default null
)
returns table (
  payment_id uuid,
  booking_id uuid,
  booking_status public.booking_status,
  payment_status public.payment_status,
  commission_rate_snapshot numeric(5,2),
  commission_amount_bdt numeric(12,2)
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_booking_id uuid;
  v_booking record;
  v_payment record;
  v_global_rate numeric(5,2) := 10.00;
  v_owner_rate numeric(5,2);
  v_owner_eff_date date;
  v_effective_rate numeric(5,2);
  v_commission numeric(12,2);
  v_owner_payout numeric(12,2);
  v_dhaka_today date;
  v_setting_val jsonb;
  v_next_pay_status public.payment_status;
  v_next_bk_status public.booking_status;
  v_history_action text;
  v_clean_notes text;
  v_pay_minutes integer := 15;
begin
  -- Step 1: Resolve parent booking_id without locking customer_payments first (deadlock-free lock order)
  select cp.booking_id into v_booking_id
  from public.customer_payments cp
  where cp.id = p_payment_id;

  if v_booking_id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

  -- Step 2: Lock booking row FIRST (`FOR UPDATE`) so expiration & verification strictly serialize
  select b.id, b.booking_reference, b.owner_id, b.customer_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.commission_rate_snapshot,
         b.commission_amount_bdt, b.payment_deadline_at, b.slot_start,
         t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = v_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;

  -- Step 3: Lock payment row SECOND (`FOR UPDATE`)
  select cp.id, cp.booking_id, cp.customer_id, cp.owner_id, cp.payment_method,
         cp.amount_bdt, cp.status, cp.created_at
    into v_payment
  from public.customer_payments cp
  where cp.id = p_payment_id
    and cp.booking_id = v_booking.id
  for update of cp;

  if v_payment.id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

  if p_actor_role <> 'admin' and v_booking.owner_id <> p_actor_id then
    raise exception 'You can only verify payments for your own turfs' using errcode = '42501';
  end if;

  v_clean_notes := nullif(trim(coalesce(p_notes, '')), '');

  if p_action in ('verify', 'mark_cash_received') then
    if p_action = 'mark_cash_received' and v_payment.payment_method <> 'cash_at_venue' then
      raise exception 'Only cash-at-venue records can be marked as cash received'
        using errcode = '22023';
    end if;

    if p_action = 'verify' and v_payment.payment_method = 'cash_at_venue' then
      raise exception 'Use mark_cash_received for cash-at-venue bookings'
        using errcode = '22023';
    end if;

    if v_payment.status in ('verified', 'cash_received', 'refunded', 'rejected') then
      raise exception 'This payment record has already been finalized (status: %)', v_payment.status
        using errcode = '22023';
    end if;

    if v_booking.payment_status in ('verified', 'cash_received', 'refunded') then
      raise exception 'Booking payment is already finalized (status: %)', v_booking.payment_status
        using errcode = '22023';
    end if;

    -- Explicitly block resurrecting an expired/released booking
    if v_booking.status = 'expired' then
      raise exception 'Booking % has already expired and its slot hold was released. Late payment verification is rejected; use the authorized admin late-payment recovery procedure if the slot is still open.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    if v_booking.status not in ('payment_verification_pending', 'accepted_awaiting_payment', 'confirmed', 'completed') then
      raise exception 'Cannot verify payment while booking is in status %', v_booking.status
        using errcode = '22023';
    end if;

    -- Check payment deadline INSIDE the locked transaction
    if v_booking.status = 'accepted_awaiting_payment'
       and v_booking.payment_deadline_at is not null
       and v_booking.payment_deadline_at <= now() then
      raise exception 'Payment deadline for booking % expired before verification. Late verification is rejected to prevent resurrecting an overdue hold.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    -- Reject non-cash verification if payment was submitted after payment_deadline_at
    if v_payment.payment_method <> 'cash_at_venue'
       and v_booking.payment_deadline_at is not null
       and v_payment.created_at > v_booking.payment_deadline_at then
      raise exception 'Payment evidence for booking % arrived after the payment deadline and cannot be verified normally.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    -- Reject non-cash verification if the session already started while payment remained unverified
    if v_payment.payment_method <> 'cash_at_venue'
       and v_booking.status = 'payment_verification_pending'
       and v_booking.slot_start <= now() then
      raise exception 'Cannot verify unconfirmed prepayment for booking % after session kickoff time has passed.', v_booking.booking_reference
        using errcode = '22023';
    end if;

    v_next_pay_status := case
      when p_action = 'mark_cash_received' then 'cash_received'::public.payment_status
      else 'verified'::public.payment_status
    end;
    v_next_bk_status := case
      when v_booking.status = 'completed' then 'completed'::public.booking_status
      else 'confirmed'::public.booking_status
    end;
    v_history_action := case
      when p_action = 'mark_cash_received' then 'cash_received'
      else 'verified'
    end;

    v_dhaka_today := (now() at time zone 'Asia/Dhaka')::date;

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'default_commission_percent';

    if v_setting_val is not null then
      begin
        v_global_rate := (v_setting_val #>> '{}')::numeric(5,2);
      exception when others then
        v_global_rate := 10.00;
      end;
    end if;

    select op.custom_commission_rate, op.custom_commission_effective_from
      into v_owner_rate, v_owner_eff_date
    from public.owner_profiles op
    where op.user_id = v_booking.owner_id;

    if v_owner_rate is not null and (v_owner_eff_date is null or v_owner_eff_date <= v_dhaka_today) then
      v_effective_rate := v_owner_rate;
    else
      v_effective_rate := v_global_rate;
    end if;

    v_effective_rate := coalesce(v_booking.commission_rate_snapshot, v_effective_rate);
    v_commission := round((v_booking.price_snapshot_bdt * v_effective_rate) / 100.0, 2);
    v_owner_payout := v_booking.price_snapshot_bdt - v_commission;

    update public.customer_payments
    set status = v_next_pay_status,
        verified_by = p_actor_id,
        verified_at = now(),
        rejection_reason = null
    where id = v_payment.id;

    insert into public.payment_verification_history (
      customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
    ) values (
      v_payment.id,
      v_booking.id,
      v_history_action,
      v_payment.status,
      v_next_pay_status,
      p_actor_id,
      coalesce(v_clean_notes, 'Payment receipt verified by turf owner')
    );

    update public.bookings
    set status = v_next_bk_status,
        payment_status = v_next_pay_status,
        payment_verified_at = coalesce(payment_verified_at, now()),
        confirmed_at = coalesce(confirmed_at, now()),
        commission_rate_snapshot = v_effective_rate,
        commission_amount_bdt = v_commission,
        owner_payout_bdt = v_owner_payout
    where id = v_booking.id;

    if v_booking.status <> v_next_bk_status then
      insert into public.booking_status_history (
        booking_id, from_status, to_status, changed_by, reason, metadata
      ) values (
        v_booking.id,
        v_booking.status,
        v_next_bk_status,
        p_actor_id,
        'Direct customer payment verified; booking confirmed',
        jsonb_build_object(
          'customer_payment_id', v_payment.id,
          'commission_rate_snapshot', v_effective_rate,
          'commission_amount_bdt', v_commission
        )
      );
    end if;

    insert into public.commission_ledger (
      booking_id,
      owner_id,
      entry_type,
      eligible_booking_amount_bdt,
      commission_rate,
      commission_amount_bdt,
      reason,
      created_by
    ) values (
      v_booking.id,
      v_booking.owner_id,
      'accrual',
      v_booking.price_snapshot_bdt,
      v_effective_rate,
      v_commission,
      format('Commission accrued on verified booking %s', v_booking.booking_reference),
      p_actor_id
    )
    on conflict (booking_id) where entry_type = 'accrual' and booking_id is not null do nothing;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'booking.confirmed',
      'in_app',
      'Payment Verified — Booking Confirmed',
      format('Your payment for %s at %s was verified. Your booking is now confirmed!', v_booking.booking_reference, v_booking.turf_name),
      '/account/bookings',
      'sent'
    );

    return query select
      v_payment.id,
      v_booking.id,
      v_next_bk_status,
      v_next_pay_status,
      v_effective_rate,
      v_commission;
    return;

  elsif p_action = 'reject' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Provide a payment rejection reason of at least 5 characters'
        using errcode = '22023';
    end if;

    if v_payment.status in ('verified', 'cash_received', 'refunded', 'rejected') then
      raise exception 'Payment record is already finalized (status: %)', v_payment.status
        using errcode = '22023';
    end if;

    if v_booking.status <> 'payment_verification_pending'
       or v_booking.payment_status in ('verified', 'cash_received', 'refunded') then
      raise exception 'Cannot reject payment while booking is in status %', v_booking.status
        using errcode = '22023';
    end if;

    if v_booking.slot_start <= now() then
      raise exception 'Cannot reopen payment window for booking % after session start time has passed', v_booking.booking_reference
        using errcode = '22023';
    end if;

    select ps.value into v_setting_val
    from public.platform_settings ps
    where ps.key = 'customer_payment_deadline_minutes';
    if v_setting_val is not null then
      begin
        v_pay_minutes := greatest(5, least(1440, (v_setting_val #>> '{}')::integer));
      exception when others then
        v_pay_minutes := 15;
      end;
    end if;

    update public.customer_payments
    set status = 'rejected',
        rejection_reason = v_clean_notes,
        verified_by = p_actor_id,
        verified_at = now()
    where id = v_payment.id;

    insert into public.payment_verification_history (
      customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
    ) values (
      v_payment.id, v_booking.id, 'rejected', v_payment.status, 'rejected', p_actor_id, v_clean_notes
    );

    update public.bookings
    set status = 'accepted_awaiting_payment',
        payment_status = 'rejected',
        payment_deadline_at = least(v_booking.slot_start, now() + make_interval(mins => v_pay_minutes))
    where id = v_booking.id;

    insert into public.booking_status_history (
      booking_id, from_status, to_status, changed_by, reason
    ) values (
      v_booking.id, v_booking.status, 'accepted_awaiting_payment', p_actor_id,
      format('Payment proof rejected: %s', v_clean_notes)
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'payment.rejected',
      'in_app',
      'Payment Verification Rejected',
      format('Payment for %s was rejected (%s). Please resubmit valid payment proof within %s minutes.', v_booking.booking_reference, v_clean_notes, v_pay_minutes),
      '/account/bookings',
      'sent'
    );

    return query select
      v_payment.id,
      v_booking.id,
      'accepted_awaiting_payment'::public.booking_status,
      'rejected'::public.payment_status,
      v_booking.commission_rate_snapshot,
      v_booking.commission_amount_bdt;
    return;

  elsif p_action = 'request_evidence' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Explain what additional payment evidence is needed (min 5 characters)'
        using errcode = '22023';
    end if;

    if v_payment.status in ('verified', 'cash_received', 'refunded', 'rejected')
       or v_booking.status not in ('payment_verification_pending', 'accepted_awaiting_payment')
       or (v_booking.status = 'accepted_awaiting_payment' and v_booking.payment_deadline_at is not null and v_booking.payment_deadline_at <= now()) then
      raise exception 'Cannot request evidence on a finalized, expired, or inactive payment'
        using errcode = '22023';
    end if;

    insert into public.payment_verification_history (
      customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
    ) values (
      v_payment.id, v_booking.id, 'additional_evidence_requested',
      v_payment.status, v_payment.status, p_actor_id, v_clean_notes
    );

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_booking.customer_id,
      'payment.evidence_requested',
      'in_app',
      'Additional Payment Evidence Requested',
      format('Turf owner requested more evidence for %s: %s', v_booking.booking_reference, v_clean_notes),
      '/account/bookings',
      'sent'
    );

    return query select
      v_payment.id,
      v_booking.id,
      v_booking.status,
      v_payment.status,
      v_booking.commission_rate_snapshot,
      v_booking.commission_amount_bdt;
    return;

  else
    raise exception 'Unsupported payment verification action' using errcode = '22023';
  end if;
end;
$$;

-- 2.4 Authorized Admin-Only Late-Payment Recovery RPC
--     Allows an administrator (with MFA + recent re-auth + written reason) to recover
--     an expired booking ONLY IF the session has not started AND no other booking/block
--     has claimed the slot (atomically enforced via row lock + exclusion constraint).
create or replace function public.engine_admin_recover_late_payment(
  p_admin_id uuid,
  p_payment_id uuid,
  p_reason text
)
returns table (
  payment_id uuid,
  booking_id uuid,
  booking_status public.booking_status,
  payment_status public.payment_status,
  commission_rate_snapshot numeric(5,2),
  commission_amount_bdt numeric(12,2)
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_admin record;
  v_booking_id uuid;
  v_booking record;
  v_payment record;
  v_clean_reason text;
  v_global_rate numeric(5,2) := 10.00;
  v_owner_rate numeric(5,2);
  v_owner_eff_date date;
  v_effective_rate numeric(5,2);
  v_commission numeric(12,2);
  v_owner_payout numeric(12,2);
  v_dhaka_today date;
  v_setting_val jsonb;
begin
  v_clean_reason := trim(coalesce(p_reason, ''));
  if length(v_clean_reason) < 10 then
    raise exception 'Provide a detailed recovery reason of at least 10 characters'
      using errcode = '22023';
  end if;

  select u.id, u.role, u.status into v_admin
  from public.users u
  where u.id = p_admin_id;

  if v_admin.id is null or v_admin.role <> 'admin' or v_admin.status <> 'active' then
    raise exception 'Only an active platform administrator can execute late-payment recovery'
      using errcode = '42501';
  end if;

  select cp.booking_id into v_booking_id
  from public.customer_payments cp
  where cp.id = p_payment_id;

  if v_booking_id is null then
    raise exception 'Payment record not found' using errcode = 'P0002';
  end if;

  -- Lock booking FIRST, then turf (FOR SHARE), then payment
  select b.id, b.booking_reference, b.turf_id, b.owner_id, b.customer_id, b.status,
         b.payment_status, b.price_snapshot_bdt, b.commission_rate_snapshot,
         b.slot_start, b.slot_end, t.name as turf_name
    into v_booking
  from public.bookings b
  join public.turfs t on t.id = b.turf_id
  where b.id = v_booking_id
  for update of b;

  select cp.id, cp.booking_id, cp.payment_method, cp.status
    into v_payment
  from public.customer_payments cp
  where cp.id = p_payment_id
    and cp.booking_id = v_booking.id
  for update of cp;

  if v_booking.status <> 'expired' then
    raise exception 'Late-payment recovery applies only to expired bookings (current status: %)', v_booking.status
      using errcode = '22023';
  end if;

  if v_booking.slot_start <= now() then
    raise exception 'Cannot recover expired booking % after session kickoff has passed', v_booking.booking_reference
      using errcode = '22023';
  end if;

  if v_payment.payment_method = 'cash_at_venue' then
    raise exception 'Late-payment recovery applies only to direct prepaid transfers (bKash/Nagad/Bank)'
      using errcode = '22023';
  end if;

  -- Verify no active reservation or blocked period has already claimed this slot
  if exists (
    select 1 from public.bookings other
    where other.turf_id = v_booking.turf_id
      and other.id <> v_booking.id
      and other.status in (
        'pending_owner_approval',
        'accepted_awaiting_payment',
        'payment_verification_pending',
        'confirmed',
        'cancellation_requested',
        'disputed'
      )
      and tstzrange(other.slot_start, other.slot_end, '[)') && tstzrange(v_booking.slot_start, v_booking.slot_end, '[)')
  ) then
    raise exception 'Slot for booking % has already been claimed by another active booking. Late-payment recovery is blocked; issue a direct refund instead.', v_booking.booking_reference
      using errcode = '23P01';
  end if;

  if exists (
    select 1 from public.blocked_periods bp
    where bp.turf_id = v_booking.turf_id
      and tstzrange(bp.starts_at, bp.ends_at, '[)') && tstzrange(v_booking.slot_start, v_booking.slot_end, '[)')
  ) then
    raise exception 'Slot for booking % is now covered by an owner blocked period. Late-payment recovery is blocked.', v_booking.booking_reference
      using errcode = '23P01';
  end if;

  v_dhaka_today := (now() at time zone 'Asia/Dhaka')::date;

  select ps.value into v_setting_val
  from public.platform_settings ps
  where ps.key = 'default_commission_percent';
  if v_setting_val is not null then
    begin
      v_global_rate := (v_setting_val #>> '{}')::numeric(5,2);
    exception when others then
      v_global_rate := 10.00;
    end;
  end if;

  select op.custom_commission_rate, op.custom_commission_effective_from
    into v_owner_rate, v_owner_eff_date
  from public.owner_profiles op
  where op.user_id = v_booking.owner_id;

  if v_owner_rate is not null and (v_owner_eff_date is null or v_owner_eff_date <= v_dhaka_today) then
    v_effective_rate := v_owner_rate;
  else
    v_effective_rate := v_global_rate;
  end if;

  v_effective_rate := coalesce(v_booking.commission_rate_snapshot, v_effective_rate);
  v_commission := round((v_booking.price_snapshot_bdt * v_effective_rate) / 100.0, 2);
  v_owner_payout := v_booking.price_snapshot_bdt - v_commission;

  update public.customer_payments
  set status = 'verified',
      verified_by = p_admin_id,
      verified_at = now(),
      rejection_reason = null
  where id = v_payment.id;

  insert into public.payment_verification_history (
    customer_payment_id, booking_id, action, from_status, to_status, acted_by, notes
  ) values (
    v_payment.id,
    v_booking.id,
    'admin_late_recovery_verified',
    v_payment.status,
    'verified',
    p_admin_id,
    v_clean_reason
  );

  -- Exclusion constraint `bookings_no_overlapping_active_slots` provides final atomic safety
  update public.bookings
  set status = 'confirmed',
      payment_status = 'verified',
      payment_verified_at = now(),
      confirmed_at = now(),
      commission_rate_snapshot = v_effective_rate,
      commission_amount_bdt = v_commission,
      owner_payout_bdt = v_owner_payout
  where id = v_booking.id;

  insert into public.booking_status_history (
    booking_id, from_status, to_status, changed_by, reason, metadata
  ) values (
    v_booking.id,
    'expired',
    'confirmed',
    p_admin_id,
    format('Authorized admin late-payment recovery: %s', v_clean_reason),
    jsonb_build_object(
      'late_payment_recovery', true,
      'customer_payment_id', v_payment.id,
      'commission_rate_snapshot', v_effective_rate,
      'commission_amount_bdt', v_commission
    )
  );

  insert into public.commission_ledger (
    booking_id, owner_id, entry_type, eligible_booking_amount_bdt,
    commission_rate, commission_amount_bdt, reason, created_by
  ) values (
    v_booking.id,
    v_booking.owner_id,
    'accrual',
    v_booking.price_snapshot_bdt,
    v_effective_rate,
    v_commission,
    format('Commission accrued via authorized late-payment recovery on %s', v_booking.booking_reference),
    p_admin_id
  )
  on conflict (booking_id) where entry_type = 'accrual' and booking_id is not null do nothing;

  insert into public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, before_state, after_state, reason
  ) values (
    p_admin_id,
    'admin',
    'booking.late_payment_recovered',
    'bookings',
    v_booking.id,
    jsonb_build_object('status', 'expired', 'payment_status', v_booking.payment_status),
    jsonb_build_object('status', 'confirmed', 'payment_status', 'verified', 'payment_id', v_payment.id),
    v_clean_reason
  );

  insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
  values
    (
      v_booking.customer_id,
      'booking.confirmed',
      'in_app',
      'Late Payment Recovered — Booking Confirmed',
      format('Administrator verified your late payment and restored booking %s at %s.', v_booking.booking_reference, v_booking.turf_name),
      '/account/bookings',
      'sent'
    ),
    (
      v_booking.owner_id,
      'booking.confirmed',
      'in_app',
      'Expired Booking Restored via Admin Recovery',
      format('Administrator verified late payment and confirmed booking %s at %s.', v_booking.booking_reference, v_booking.turf_name),
      '/owner/bookings',
      'sent'
    );

  return query select
    v_payment.id,
    v_booking.id,
    'confirmed'::public.booking_status,
    'verified'::public.payment_status,
    v_effective_rate,
    v_commission;
end;
$$;

revoke all on function public.engine_expire_overdue_bookings() from public, anon, authenticated;
revoke all on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) from public, anon, authenticated;
revoke all on function public.engine_admin_recover_late_payment(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.engine_expire_overdue_bookings() to service_role;
grant execute on function public.engine_submit_customer_payment(uuid, uuid, public.payment_method, numeric, text, timestamptz, text) to service_role;
grant execute on function public.engine_owner_verify_payment(uuid, public.user_role, uuid, text, text) to service_role;
grant execute on function public.engine_admin_recover_late_payment(uuid, uuid, text) to service_role;
