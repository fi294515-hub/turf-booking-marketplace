# Database Architecture, RLS Matrix & Backup/Recovery Strategy

**Phase:** Phase 1 — Database and Backend Foundation
**Database Engine:** Supabase PostgreSQL 15+ (`ap-southeast-1` recommended for Bangladesh)
**Timezone Convention:** Persist timestamps in UTC (`timestamptz`); report business dates in `Asia/Dhaka` (`UTC+6`).
**Monetary Convention:** Exact `NUMERIC(12,2)` in PostgreSQL and integer paisa in application helpers — zero floating-point arithmetic.

---

## 1. Versioned Migration Sequence

All schema changes live in `supabase/migrations/` and are applied sequentially:

1. `20261231000001_extensions_enums_and_helpers.sql` — `pgcrypto`, `btree_gist`, non-exposed `private` schema, domain enums, `set_updated_at()`, and `prevent_ledger_mutation()`.
2. `20261231000002_core_users_and_turfs.sql` — `users`, `customer_profiles`, `owner_profiles`, `turfs`, `turf_approval_history`, `turf_images`, `turf_facilities`, `turf_operating_hours`, `turf_slots`, `blocked_periods`, auth signup trigger (`handle_new_auth_user` always assigns `customer`).
3. `20261231000003_bookings_payments_and_commissions.sql` — `bookings` (with `btree_gist` exclusion constraint `bookings_no_overlapping_active_slots`), `booking_status_history`, `customer_payments`, `payment_verification_history`, `commission_statements`, `commission_ledger` (immutable), `commission_payments`, and overlap/integrity triggers.
4. `20261231000004_experience_trust_and_governance.sql` — `cancellation_requests`, `refund_requests`, `reviews` (with completed-booking eligibility trigger & rating sync), `favorites`, `notifications`, `disputes`, `audit_logs` (immutable), and seeded `platform_settings`.
5. `20261231000005_row_level_security.sql` — Enables RLS on all 25 tables in `public`, installs `private` schema role helpers, adds column-level privilege guards (`users`, `owner_profiles`, `turfs`), and defines consolidated role-isolated policies.

---

## 2. Database-Level Business Invariants

| Invariant | Enforcement Mechanism |
| --- | --- |
| No overlapping active bookings on the same turf | PostgreSQL `EXCLUDE USING gist (turf_id WITH =, slot_range WITH &&) WHERE (status IN (...))` |
| Blocked periods cannot overwrite confirmed bookings | `BEFORE INSERT OR UPDATE` trigger `blocked_periods_no_confirmed_overlap` |
| Unapproved or inactive turfs cannot be booked | `BEFORE INSERT` trigger `bookings_validate_integrity` + `CHECK (NOT is_active OR approval_status = 'approved')` |
| Owners cannot self-approve turfs or change commission rates | RLS policies + `BEFORE UPDATE` triggers `turfs_guard_privileged_columns` & `owner_profiles_guard_privileged_columns` |
| Customers cannot self-escalate roles | `handle_new_auth_user()` hardcodes `'customer'` + `users_guard_privileged_columns` trigger |
| Financial & audit history is immutable | `BEFORE UPDATE OR DELETE` trigger `prevent_ledger_mutation()` on `commission_ledger`, `booking_status_history`, `payment_verification_history`, and `audit_logs` |
| Only completed bookings can be reviewed (max 1 per booking) | `UNIQUE(booking_id)` + `BEFORE INSERT` trigger `reviews_validate_eligibility` |

---

## 3. Row Level Security (RLS) Isolation Summary

- **Anonymous (`anon`):** May ONLY read approved, active `turfs`, their `turf_images`, `turf_facilities`, `turf_operating_hours`, active `turf_slots`, and published `reviews`. All other tables deny anonymous access.
- **Customer (`customer`):** Reads/updates own `users` safe fields, `customer_profiles`, `favorites`, `notifications`; reads own `bookings`, `booking_status_history`, `customer_payments`, `payment_verification_history`, `cancellation_requests`, `refund_requests`, `disputes`; submits eligible `reviews` for own completed bookings. Zero visibility into `owner_profiles`, `commission_*`, `blocked_periods`, `audit_logs`, or other customers' bookings.
- **Turf Owner (`owner`):** Reads/updates ONLY assigned `turfs` (protected governance columns locked) and their child resources (`turf_images`, `turf_facilities`, `turf_operating_hours`, `turf_slots`, `blocked_periods`); reads bookings, payment submissions, cancellations, refunds, and disputes ONLY for own turfs (`owner_id = auth.uid()`); reads ONLY own `commission_statements`, `commission_ledger`, and `commission_payments` and submits own settlement records. Zero cross-owner visibility.
- **Administrator (`admin`):** Full read/governance access via verified server-side role checks and RLS `private.is_admin()`, with sensitive actions logged in `audit_logs`.

---

## 4. Backup, Point-in-Time Recovery & Disaster Recovery Strategy

### 4.1 Backup Tiers
1. **Automated Daily Logical Backups (Supabase Managed):** Enabled on production project (minimum 7-day retention on Pro; upgrade to 30-day retention as transaction volume grows).
2. **Point-in-Time Recovery (PITR):** Enable Supabase PITR before Phase 12 production launch so PostgreSQL WAL archives allow restoring to any second in the recovery window (target **RPO ≤ 1 minute**, **RTO ≤ 30 minutes**).
3. **Pre-Migration Snapshot Rule:** Before running any production schema migration, capture a manual backup / verified WAL timestamp and test the migration end-to-end on the `staging` Supabase project first.

### 4.2 Recovery Runbook
1. **Detect & Contain:** Pause scheduled expiration jobs and enable maintenance notice if corruption or unintended data mutation is detected.
2. **Restore to Isolated Branch/Project First:** Restore the backup or PITR timestamp into a separate staging/recovery database instance — never blindly overwrite production before inspecting recovered data.
3. **Verify Integrity:** Validate row counts and financial invariants (`bookings`, `customer_payments`, `commission_ledger`, `commission_statements`) against `audit_logs`.
4. **Promote & Reconcile:** Cut over or surgically replay verified records, then run `get_advisors` (security + performance) and smoke tests before reopening traffic.
5. **Quarterly Restore Drill:** Perform a scheduled restore test into staging during Phase 11 (and quarterly post-launch) to verify backups are restorable and runbooks stay accurate.
