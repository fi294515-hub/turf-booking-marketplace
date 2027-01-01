# Phase 12 — Production Operations & Launch Runbook

## 1. Live Production Infrastructure

| Component | Details |
|---|---|
| **Production URL** | https://turf-booking-marketplace.vercel.app |
| **Vercel Project** | `turf-booking-marketplace` (`prj_OCqw22FricrwxAhS0fSTSP1SslqL`, Team: `fi294515-2505`) |
| **Runtime & Region** | Next.js `16.5.3` · Node.js `26.x` LTS · Fluid Compute · Region `sin1` (Singapore) |
| **Deployment Protection** | `preview` only (Production is publicly accessible over HTTPS) |
| **Vercel Web Analytics** | Enabled |
| **Vercel Schedules (`Asia/Dhaka`)** | `expire-overdue-bookings` (`*/15 * * * *`, **backup cleanup only** — public availability via `turf_busy_slots.expires_at` and transactional `engine_create_booking_request` expire overdue holds immediately on demand with zero cron delay), `send-booking-reminders` (`*/15 * * * *`), secured with `CRON_SECRET` / `SCHEDULE_SECRET` |
| **Supabase Database** | `turf-booking-marketplace` (`bcygkeopzjqkfopzibbj`, `ap-southeast-1`, 22 migrations `0001`–`0022`, 0 Security Advisor warnings) |
| **Health & Readiness Endpoints** | `GET https://turf-booking-marketplace.vercel.app/api/health?deep=1` · `GET https://turf-booking-marketplace.vercel.app/api/ready` (fails closed `503` if `SUPABASE_SERVICE_ROLE_KEY` is missing or invalid) |
| **Startup & Fail-Closed Guard** | `src/instrumentation.ts` validates required server env on production boot; critical booking, payment, rate-limit, and admin services fail closed (`503 CONFIGURATION_ERROR`) with zero silent fallback to insecure clients; `npm run check:security` enforces browser isolation in CI |

---

## 2. Final Owner-Supplied Secrets Required to Activate Full Admin/Booking Mutations

For security, neither Supabase MCP nor third-party dashboards expose private secret keys automatically. Add these two values in **Vercel Dashboard → `turf-booking-marketplace` → Settings → Environment Variables (Production)**, then trigger one redeploy (`vercel deploy --prod --yes` or Vercel Dashboard Redeploy):

1. **`SUPABASE_SERVICE_ROLE_KEY`** *(Sensitive, Production)*
   - Source: Supabase Dashboard (`bcygkeopzjqkfopzibbj`) → **Project Settings → API Keys → `service_role` / secret key**.
   - Enables: Booking engine transactional RPCs, payment evidence signed URLs, owner invitations, admin dashboards, commissions, reviews/disputes, and scheduled expiration/reminder sweeps.
2. **`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`** *(Plain, Production)*
   - Source: Google Cloud Console → **APIs & Services → Credentials** (enable **Maps JavaScript API**).
   - **Mandatory Key Restriction:** Set **Application restriction → HTTP referrers** to `https://turf-booking-marketplace.vercel.app/*` (and your custom domain once added), and **API restriction** to **Maps JavaScript API** only.

Optional Email/SMS channels (already wired via provider abstraction in [provider.ts](../src/lib/notifications/provider.ts)):
- Email: Set `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY`, `EMAIL_FROM`
- SMS (Bangladesh): Set `SMS_PROVIDER=sslwireless`, `SMS_API_KEY`, `SMS_SENDER_ID`

---

## 3. Supabase Auth & First Administrator Bootstrap

1. In Supabase Dashboard → **Authentication → URL Configuration**:
   - **Site URL:** `https://turf-booking-marketplace.vercel.app` (or custom domain)
   - **Redirect URLs:**
     - `https://turf-booking-marketplace.vercel.app/auth/callback`
     - `https://turf-booking-marketplace.vercel.app/reset-password`
2. Register your administrator email via `/register` (or create user in Supabase Auth), then promote that account once in Supabase SQL Editor:
   ```sql
   update public.users
   set role = 'admin', status = 'active'
   where email = 'your-admin-email@example.com';
   ```
3. Sign in at `https://turf-booking-marketplace.vercel.app/admin-login` to:
   - Invite and verify your initial turf owners (`/admin/owners`)
   - Create and approve your first pilot turfs (`/admin/turfs`)
   - Monitor live daily bookings (`/admin/analytics`) and commissions (`/admin/commissions`)

---

## 4. Ongoing Verification & Rollback Commands

- **Production Smoke Test:**
  ```bash
  node scripts/prod-smoke.mjs https://turf-booking-marketplace.vercel.app
  ```
- **Rollback to Previous Deployment:**
  ```bash
  vercel rollback <deployment-url-or-id>
  ```
- **Inspect Live Logs:**
  ```bash
  vercel logs --deployment https://turf-booking-marketplace.vercel.app
  ```
