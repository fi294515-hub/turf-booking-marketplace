# Database Architecture, RLS Matrix & Backup/Disaster Recovery Runbook

**Database Engine:** Supabase PostgreSQL 17 (`ap-southeast-1`, Singapore)
**Timezone Convention:** Persist timestamps in UTC (`timestamptz`); report business dates in `Asia/Dhaka` (`UTC+6`).
**Monetary Convention:** Exact `NUMERIC(12,2)` in PostgreSQL and integer paisa in application helpers — zero floating-point arithmetic.

---

## 1. Versioned Migration Sequence

All schema changes live in `supabase/migrations/` (`0001`–`0026`) and are applied sequentially. Key invariants:

| Invariant | Enforcement Mechanism |
| --- | --- |
| No overlapping active bookings on the same turf | PostgreSQL `EXCLUDE USING gist (turf_id WITH =, slot_range WITH &&)` + per-`(turf_id, dhaka_date)` `pg_advisory_xact_lock` |
| Zero-delay hold expiration | `turf_busy_slots.expires_at` + on-demand transactional expiry inside `engine_create_booking_request`; `*/15` schedule is backup cleanup only |
| Blocked periods cannot overwrite confirmed bookings | `BEFORE INSERT OR UPDATE` trigger `blocked_periods_no_confirmed_overlap` |
| Unapproved turfs or unverified owners cannot be published | `CHECK (NOT is_active OR approval_status = 'approved')` + `turfs_require_verified_owner_before_publish` trigger requiring verified KYC & signed owner agreement |
| Financial & audit history is immutable | `prevent_ledger_mutation()` trigger on `commission_ledger`, `booking_status_history`, `payment_verification_history`, `payment_evidence_access_logs`, `dr_verification_logs`, and `audit_logs` |
| Commission accounting reconciliation | Every financial event carries an idempotency key; cancellations/refunds auto-reverse accrued commission; `engine_commission_dashboard_summary` checks `Generated + Adjustments/Reversals - Settled = Net Ledger` (`discrepancyPaisa = 0`) |
| Least-privilege REST & RPC isolation | 100% RLS enabled across all `public` tables; `anon` has 0 write grants; `authenticated` has 0 write grants on financial/audit/governance tables; all `engine_*` RPCs executable ONLY by `service_role`; verified continuously by `npm run check:rls-rest` |

---

## 2. Backup, Point-in-Time Recovery (PITR) & Disaster Recovery Policy

> [!IMPORTANT]
> **Target vs. Proven Status:** TurfBD's initial business continuity targets are **RPO ≤ 15 minutes** and **RTO ≤ 4 hours**. Do **NOT** treat these targets as achieved until:
> 1. Supabase Pro + PITR (or verified WAL archiving) is active on the production project, **and**
> 2. A full restoration drill into an isolated project/branch has been executed and logged in `/admin/security` (`public.dr_verification_logs`) proving measured RPO ≤ 15 min and RTO ≤ 4 hours.

### 2.1 Four-Layer Protection Model
1. **Automated Daily Logical Backups (Supabase Managed):** Enabled on production PostgreSQL (7-day retention on Pro; upgrade to 30-day retention as transaction volume scales).
2. **Point-in-Time Recovery (PITR — Required for ≤ 15 min RPO):** Enable the Supabase PITR add-on on the production project prior to commercial launch. Without PITR, daily backups alone have an effective RPO of up to **24 hours**, NOT 15 minutes.
3. **Separate Checksummed Daily Financial Archive (`financial-archives` private bucket):**
   - Scheduled daily at **02:00 Asia/Dhaka** via Vercel Schedule `daily-financial-archive` (`POST /api/schedules/financial-archive`, authenticated with `CRON_SECRET`) and manually triggerable from `/admin/security`.
   - Exports `commission_ledger`, `commission_payments`, `commission_statements`, `customer_payments`, `bookings`, and `audit_logs` alongside the server-verified reconciliation totals, computes a **SHA-256 checksum**, writes the archive to the private `financial-archives` bucket (zero client access), and records an immutable row in `public.dr_verification_logs`.
   - Recommended offsite mirror: download the latest `daily/YYYY-MM-DD/financial-snapshot-*.json` monthly/weekly to an independent cold-storage bucket (e.g., encrypted S3/R2/Google Drive vault) so financial records survive even a full cloud-vendor account outage.
4. **Backup Monitoring:** `/admin/security` continuously flags `Financial Archive: stale` if > 36 hours have elapsed since the last verified archive snapshot and flags `RPO/RTO Targets Unverified` if no passing quarterly restore drill has been logged within the last 90 days.

---

## 3. Storage Asset Recovery Procedure

Database dumps/PITR restore PostgreSQL metadata rows (`turf_images`, `customer_payments.evidence_storage_path`, `owner_verification_documents.storage_path`), **not** object binaries inside Supabase Storage buckets.

| Bucket | Visibility | Recovery Strategy |
| --- | --- | --- |
| `payment-evidence` | Private (server-signed 120s URLs only) | Periodically mirror bucket objects to encrypted offsite object storage (preserving `<booking_id>/<uuid>.<ext>` keys) and verify object existence against `customer_payments.evidence_storage_path` + `evidence_sha256` during quarterly drills. |
| `owner-verification-docs` | Private (server-signed 120s URLs only) | Mirror to encrypted offsite storage; verify against `owner_verification_documents.file_sha256`. Never expose publicly during restore. |
| `financial-archives` | Private (server-only) | Mirror daily JSON snapshots to independent offsite storage; validate SHA-256 checksums against `dr_verification_logs.sha256_checksum`. |
| `turf-images` | Public read, owner-scoped write | Mirror bucket periodically; cross-check `turf_images.storage_path` so restored public listings do not render broken images. |

---

## 4. Database Migration Rollback Procedure

1. **Pre-Migration Checklist (Mandatory):**
   - Test the migration on an isolated staging branch/project first.
   - Run `POST /api/admin/security/dr` (`run_financial_archive`) and note the exact UTC WAL timestamp before applying to production.
   - Prefer **expand-and-contract** (additive columns, backward-compatible defaults, idempotent `CREATE OR REPLACE`) over destructive `DROP COLUMN` / `DROP TABLE` statements.
2. **If a Migration Causes Production Errors:**
   - **Code-only regression:** Immediately run `vercel rollback <previous-deployment-id>` while leaving additive DB columns intact.
   - **Schema/RPC regression (no data corruption):** Ship a forward-fix migration (`00XX_revert_...sql`) restoring the prior function body or constraint — never hand-edit applied migration files.
   - **Data corruption / unintended bulk mutation:** Execute the Emergency Recovery Playbook below using PITR to the pre-migration UTC timestamp.

---

## 5. Quarterly Restoration Drill Procedure (Required Every 90 Days)

1. **Start Timer (`T0`)** and record the exact target recovery timestamp (`T_target`) — e.g., 5 minutes prior to `T0`.
2. **Restore into an Isolated Target:** Use Supabase Dashboard → **Database → Backups / PITR → Restore to New Project** (or a clean staging branch). **Never overwrite production during a drill.**
3. **Verify Schema & Row Counts:** Compare `bookings`, `customer_payments`, `commission_ledger`, `commission_payments`, `commission_statements`, and `audit_logs` counts against the latest `dr_verification_logs` snapshot.
4. **Verify Financial Reconciliation:** Run `SELECT public.engine_commission_dashboard_summary(NULL);` on the restored instance and confirm `totals.reconciled = true` and `totals.discrepancyPaisa = 0`.
5. **Verify Storage Recovery:** Confirm sample objects from `payment-evidence`, `owner-verification-docs`, and `turf-images` download cleanly and match stored SHA-256 hashes.
6. **Stop Timer (`T_end`):**
   - Compute `measured_rpo_minutes` = minutes between `T_target` and latest committed transaction present in the restored DB.
   - Compute `measured_rto_minutes` = `T_end - T0`.
7. **Record Immutable Drill Proof:** Log the drill in `/admin/security` (**Backup, Financial Archival & Disaster Recovery Readiness → Record Quarterly Restoration Drill Result**). Only drills with `measured_rpo_minutes <= 15`, `measured_rto_minutes <= 240`, ledger reconciliation passed, and storage verified mark targets as **Proven**.

---

## 6. Emergency Production Recovery Playbook

1. **Detect & Contain (0–15 min):**
   - Confirm scope via `GET /api/ready`, Vercel runtime logs, and Supabase Logs Explorer.
   - Pause scheduled jobs if corruption is ongoing and disable risky admin actions.
2. **Isolate & Restore (15–90 min):**
   - Restore the last known-good PITR timestamp (or latest daily backup + replay from `financial-archives`) into a **new isolated Supabase project**.
   - Never run destructive recovery directly on the live production database before validating the restored copy.
3. **Verify Financial & Security Integrity (90–150 min):**
   - Run `SELECT public.engine_commission_dashboard_summary(NULL);` → confirm `reconciled = true`.
   - Run `npm run check:rls-rest` against the restored project → confirm 100% allow/deny tests pass.
   - Verify Supabase Security Advisor reports 0 table/RLS/function warnings.
4. **Cut Over & Reconcile (150–240 min):**
   - Update `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in Vercel Production Environment Variables if promoting a newly restored project, then redeploy.
   - Verify `GET /api/ready` returns `200 OK` and run `node scripts/prod-smoke.mjs https://turf-booking-marketplace.vercel.app`.
   - Publish post-incident report and reconcile any bookings created during the outage window.
