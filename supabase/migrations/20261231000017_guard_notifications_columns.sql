-- ============================================================================
-- Migration 0017: Phase 9-12 Audit — Guard Immutable Notification Columns
-- Restricts authenticated non-admin UPDATEs on public.notifications strictly
-- to `is_read` and `read_at` so users cannot tamper with titles, bodies,
-- event_types, or reminder idempotency metadata.
-- ============================================================================

create or replace function private.guard_notifications_privileged_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if new.user_id is distinct from old.user_id
      or new.event_type is distinct from old.event_type
      or new.channel is distinct from old.channel
      or new.title is distinct from old.title
      or new.body is distinct from old.body
      or new.action_url is distinct from old.action_url
      or new.metadata is distinct from old.metadata
      or new.delivery_status is distinct from old.delivery_status
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Insufficient privileges to modify immutable notification fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists notifications_guard_privileged_columns on public.notifications;
create trigger notifications_guard_privileged_columns
  before update on public.notifications
  for each row execute function private.guard_notifications_privileged_columns();
