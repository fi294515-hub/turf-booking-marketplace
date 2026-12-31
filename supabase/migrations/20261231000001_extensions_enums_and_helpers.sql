-- ============================================================================
-- Migration 0001: Extensions, Private Schema, Domain Enums & Core Helpers
-- Phase 1 — Database and Backend Foundation (TurfBD Marketplace)
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Dedicated non-exposed schema for privileged SECURITY DEFINER helper functions
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Domain Enum Types
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('customer', 'owner', 'admin');
  end if;

  if not exists (select 1 from pg_type where typname = 'account_status') then
    create type public.account_status as enum ('active', 'suspended', 'pending_verification');
  end if;

  if not exists (select 1 from pg_type where typname = 'turf_approval_status') then
    create type public.turf_approval_status as enum (
      'draft',
      'pending_review',
      'approved',
      'rejected',
      'suspended'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'booking_status') then
    create type public.booking_status as enum (
      'pending_owner_approval',
      'accepted_awaiting_payment',
      'payment_verification_pending',
      'confirmed',
      'completed',
      'rejected',
      'expired',
      'cancellation_requested',
      'cancelled',
      'disputed',
      'no_show'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum (
      'not_submitted',
      'evidence_submitted',
      'verification_pending',
      'verified',
      'rejected',
      'refunded',
      'cash_pending',
      'cash_received'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum (
      'bkash',
      'nagad',
      'bank_transfer',
      'cash_at_venue',
      'other'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'commission_entry_type') then
    create type public.commission_entry_type as enum (
      'accrual',
      'adjustment',
      'reversal',
      'settlement'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'notification_channel') then
    create type public.notification_channel as enum ('in_app', 'email', 'sms');
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- Shared Trigger Functions (placed in private schema)
-- ----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.prevent_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Immutable record in table %.% cannot be modified or deleted',
    tg_table_schema, tg_table_name
    using errcode = '42501';
end;
$$;
