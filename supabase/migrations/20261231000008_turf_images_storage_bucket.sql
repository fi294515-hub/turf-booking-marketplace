-- ============================================================================
-- Migration 0008: Supabase Storage `turf-images` Bucket & Owner-Scoped Policies
-- Enforces image MIME allowlist, 5 MB file limit, public read for display,
-- and owner/admin-only INSERT/UPDATE/DELETE scoped to `<turf_id>/...` prefix.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'turf-images',
  'turf-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_manage_turf_storage_path(p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text;
begin
  if private.is_admin() then
    return true;
  end if;

  v_folder := split_part(coalesce(p_object_name, ''), '/', 1);
  if v_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  return private.owns_turf(v_folder::uuid);
end;
$$;

revoke all on function private.can_manage_turf_storage_path(text) from public, anon, authenticated;
grant execute on function private.can_manage_turf_storage_path(text) to authenticated;

drop policy if exists "turf_images_storage_public_read" on storage.objects;
create policy "turf_images_storage_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'turf-images');

drop policy if exists "turf_images_storage_owner_insert" on storage.objects;
create policy "turf_images_storage_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'turf-images'
    and (select private.can_manage_turf_storage_path(name))
  );

drop policy if exists "turf_images_storage_owner_update" on storage.objects;
create policy "turf_images_storage_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'turf-images'
    and (select private.can_manage_turf_storage_path(name))
  )
  with check (
    bucket_id = 'turf-images'
    and (select private.can_manage_turf_storage_path(name))
  );

drop policy if exists "turf_images_storage_owner_delete" on storage.objects;
create policy "turf_images_storage_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'turf-images'
    and (select private.can_manage_turf_storage_path(name))
  );
