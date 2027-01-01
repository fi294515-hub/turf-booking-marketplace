# Phase 11/12 — Production Release, Monitoring & Recovery Checklist

Use this operational runbook before cutting over to production in **Phase 12**.

---

## 1. Environment Variables (Vercel Production)

Verify every required secret is configured in Vercel Project Settings (**Production** scope only for live keys; never commit `.env.local`):

- [ ] `NEXT_PUBLIC_APP_URL` — Production HTTPS domain (e.g. `https://turfbd.com`)
- [ ] `NEXT_PUBLIC_SUPABASE_URL` — Production Supabase project URL
- [ ] `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key
- [ ] `SUPABASE_SERVICE_ROLE_KEY` — Server-only secret (never prefixed with `NEXT_PUBLIC_`)
- [ ] `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` — Browser key restricted by HTTP referrer (`https://<domain>/*`) and Maps JavaScript API only
- [ ] `SCHEDULE_SECRET` — Cryptographically random string (≥ 32 chars) used by Vercel Schedules / `CRON_SECRET`
- [ ] `EMAIL_PROVIDER` (`resend` or `none`), `EMAIL_API_KEY`, `EMAIL_FROM`
- [ ] `SMS_PROVIDER` (`sslwireless` or `none`), `SMS_API_KEY`, `SMS_SENDER_ID`

---

## 2. Supabase Production Configuration

- [ ] All 16 migrations (`0001`–`0016`) applied cleanly and verified via `supabase_mcp:list_migrations`
- [ ] Supabase Auth Site URL & Redirect URLs set to `https://<domain>/auth/callback` and `https://<domain>/reset-password`
- [ ] Email confirmation enabled for customer registration
- [ ] First Platform Administrator account promoted via SQL (`UPDATE public.users SET role = 'admin', status = 'active' WHERE email = '...'`)
- [ ] Supabase Security Advisor confirms **0 warnings**
- [ ] Daily automated database backups (and Point-in-Time Recovery on Pro plan) verified enabled in Supabase Dashboard

---

## 3. Backup & Recovery Drill Procedure

See [DATABASE_AND_RECOVERY.md](./DATABASE_AND_RECOVERY.md) for detailed retention architecture. Before launch:

1. **Logical Backup Test:** Take an encrypted `pg_dump --format=custom --no-owner` snapshot and confirm non-zero archive integrity via `pg_restore --list`.
2. **Restore Verification:** Restore into a staging Supabase branch/project and confirm:
   - All 26 tables + `btree_gist` exclusion constraint `bookings_no_overlapping_active_slots` exist
   - All immutability triggers (`commission_ledger`, `booking_status_history`, `payment_verification_history`, `audit_logs`) remain active
   - Row counts match source
3. **Recovery Targets:**
   - RPO: ≤ 24 hours (daily automated backups) or ≤ 5 minutes with Supabase PITR enabled
   - RTO: ≤ 60 minutes

---

## 4. Vercel Schedules, Monitoring & Alerting

- [ ] Confirm both static schedules in [vercel.json](../vercel.json) are active in Vercel Production:
  - `expire-overdue-bookings` (`* * * * *`, `Asia/Dhaka` → `POST /api/schedules/expire-bookings`) *(adjust cadence to `*/15 * * * *` if deploying on Vercel Hobby plan)*
  - `send-booking-reminders` (`*/15 * * * *`, `Asia/Dhaka` → `POST /api/schedules/booking-reminders`)
- [ ] Configure uptime monitoring against `GET https://<domain>/api/health?deep=1` (alert on non-`200` or latency > `3,000 ms`)
- [ ] Enable Vercel Speed Insights / Observability and alert on `5xx` error rate spikes
- [ ] Set Vercel Function preferred region to `sin1` (Singapore) to co-locate with Supabase `ap-southeast-1`

---

## 5. Production Launch Smoke Tests (Phase 12)

- [ ] Customer registration + email verification + login works end-to-end
- [ ] Admin creates & verifies first turf owner; owner accepts invite and logs into `/owner`
- [ ] Admin approves first turf listing; listing appears publicly on `/turfs` and map markers load
- [ ] Customer submits booking request → owner accepts → customer submits payment details & supporting evidence → owner verifies receipt in their account → booking becomes `confirmed` & commission accrues in `/admin/commissions`
- [ ] `/admin/analytics` displays accurate Today's Dhaka Pulse (`Created Today` vs `Sessions Today` vs `Verified Payments Today`)
- [ ] Run `node scripts/phase11-verify.mjs https://<production-domain>` post-deploy (verify zero `5xx` and all headers active)
