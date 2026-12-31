-- ============================================================================
-- Migration 0002: Users, Profiles, Turfs, Availability & Blocked Periods
-- Tables 1–9 (+ turf_approval_history)
-- ============================================================================

-- 1. users (1:1 with auth.users; authoritative server-managed role & status)
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  phone text,
  role public.user_role not null default 'customer',
  status public.account_status not null default 'active',
  suspended_at timestamptz,
  suspended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_email_lowercase_chk check (email = lower(trim(email)))
);

create index users_role_status_idx on public.users (role, status);
create index users_phone_idx on public.users (phone) where phone is not null;

create trigger users_set_updated_at
  before update on public.users
  for each row execute function private.set_updated_at();

-- 2. customer_profiles
create table public.customer_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  preferred_city text,
  preferred_area text,
  date_of_birth date,
  emergency_contact text,
  notification_preferences jsonb not null default '{"in_app": true, "email": true, "sms": false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger customer_profiles_set_updated_at
  before update on public.customer_profiles
  for each row execute function private.set_updated_at();

-- 3. owner_profiles
create table public.owner_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  business_name text not null,
  trade_license_number text,
  nid_number text,
  business_phone text not null,
  business_address text,
  city text not null default 'Dhaka',
  payout_bkash_number text,
  payout_nagad_number text,
  payout_bank_details jsonb,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected')),
  verified_by uuid references public.users(id) on delete set null,
  verified_at timestamptz,
  verification_notes text,
  custom_commission_rate numeric(5,2)
    check (custom_commission_rate is null or (custom_commission_rate >= 0 and custom_commission_rate <= 100)),
  custom_commission_effective_from date,
  invited_by uuid references public.users(id) on delete set null,
  invited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index owner_profiles_verification_status_idx on public.owner_profiles (verification_status);
create index owner_profiles_verified_by_idx on public.owner_profiles (verified_by) where verified_by is not null;
create index owner_profiles_invited_by_idx on public.owner_profiles (invited_by) where invited_by is not null;

create trigger owner_profiles_set_updated_at
  before update on public.owner_profiles
  for each row execute function private.set_updated_at();

-- 4. turfs
create table public.turfs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete restrict,
  slug text not null unique,
  name text not null,
  description text not null,
  address text not null,
  area text not null,
  city text not null default 'Dhaka',
  latitude numeric(9,6) not null check (latitude between -90 and 90),
  longitude numeric(9,6) not null check (longitude between -180 and 180),
  contact_phone text,
  turf_type text,
  dimensions text,
  rules text,
  base_price_bdt numeric(12,2) not null check (base_price_bdt >= 0),
  slot_duration_minutes integer not null default 60
    check (slot_duration_minutes in (30, 60, 90, 120)),
  approval_status public.turf_approval_status not null default 'pending_review',
  is_active boolean not null default false,
  is_featured boolean not null default false,
  approved_by uuid references public.users(id) on delete set null,
  approved_at timestamptz,
  rejection_reason text,
  average_rating numeric(3,2) not null default 0 check (average_rating between 0 and 5),
  review_count integer not null default 0 check (review_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A turf cannot be active publicly unless approved
  constraint turfs_active_requires_approved_chk
    check (not is_active or approval_status = 'approved')
);

create index turfs_owner_id_idx on public.turfs (owner_id);
create index turfs_approved_by_idx on public.turfs (approved_by) where approved_by is not null;
create index turfs_public_discovery_idx
  on public.turfs (city, area, base_price_bdt)
  where approval_status = 'approved' and is_active = true;
create index turfs_approval_status_idx on public.turfs (approval_status, created_at desc);
create index turfs_featured_idx
  on public.turfs (average_rating desc, created_at desc)
  where approval_status = 'approved' and is_active = true and is_featured = true;

create trigger turfs_set_updated_at
  before update on public.turfs
  for each row execute function private.set_updated_at();

-- 4b. turf_approval_history (audit trail for listing approvals/rejections/suspensions)
create table public.turf_approval_history (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  from_status public.turf_approval_status,
  to_status public.turf_approval_status not null,
  acted_by uuid not null references public.users(id) on delete restrict,
  reason text,
  created_at timestamptz not null default now()
);

create index turf_approval_history_turf_id_idx on public.turf_approval_history (turf_id, created_at desc);
create index turf_approval_history_acted_by_idx on public.turf_approval_history (acted_by);

-- 5. turf_images
create table public.turf_images (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  alt_text text,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index turf_images_turf_id_idx on public.turf_images (turf_id, sort_order);

create trigger turf_images_set_updated_at
  before update on public.turf_images
  for each row execute function private.set_updated_at();

-- 6. turf_facilities
create table public.turf_facilities (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  facility_key text not null,
  label text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint turf_facilities_unique_per_turf unique (turf_id, facility_key)
);

create index turf_facilities_facility_key_idx on public.turf_facilities (facility_key, turf_id);

create trigger turf_facilities_set_updated_at
  before update on public.turf_facilities
  for each row execute function private.set_updated_at();

-- 7. turf_operating_hours
create table public.turf_operating_hours (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  open_time time not null,
  close_time time not null,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint turf_operating_hours_unique_day unique (turf_id, day_of_week),
  constraint turf_operating_hours_valid_window check (is_closed or close_time > open_time)
);

create index turf_operating_hours_turf_id_idx on public.turf_operating_hours (turf_id);

create trigger turf_operating_hours_set_updated_at
  before update on public.turf_operating_hours
  for each row execute function private.set_updated_at();

-- 8. turf_slots (availability and dynamic time-period pricing rules)
create table public.turf_slots (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  day_of_week smallint check (day_of_week is null or day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  price_bdt numeric(12,2) not null check (price_bdt >= 0),
  label text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint turf_slots_valid_window check (end_time > start_time)
);

create index turf_slots_turf_active_idx on public.turf_slots (turf_id, day_of_week) where is_active = true;

create trigger turf_slots_set_updated_at
  before update on public.turf_slots
  for each row execute function private.set_updated_at();

-- 9. blocked_periods
create table public.blocked_periods (
  id uuid primary key default gen_random_uuid(),
  turf_id uuid not null references public.turfs(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  period_range tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  reason text not null,
  block_type text not null default 'manual'
    check (block_type in ('manual', 'maintenance', 'holiday', 'private_event')),
  created_by uuid not null references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blocked_periods_valid_window check (ends_at > starts_at)
);

create index blocked_periods_turf_range_gist_idx
  on public.blocked_periods using gist (turf_id, period_range);
create index blocked_periods_created_by_idx on public.blocked_periods (created_by);

create trigger blocked_periods_set_updated_at
  before update on public.blocked_periods
  for each row execute function private.set_updated_at();

-- ----------------------------------------------------------------------------
-- Auth Signup Sync Trigger (always assigns 'customer' on self-registration)
-- Never trusts user_metadata for privileged roles!
-- ----------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_phone text;
begin
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user@turfbd.local'), '@', 1)
  );
  v_phone := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');

  insert into public.users (id, email, full_name, phone, role, status)
  values (
    new.id,
    lower(trim(new.email)),
    v_full_name,
    v_phone,
    'customer',
    'active'
  )
  on conflict (id) do nothing;

  insert into public.customer_profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();
