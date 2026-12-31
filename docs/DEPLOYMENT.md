# Initial Deployment Plan & Environment Strategy

**Platform:** Vercel (Next.js 16 on Fluid Compute, Node.js 26 LTS)
**Database / Auth / Storage:** Supabase PostgreSQL (closest region to Bangladesh: Singapore `ap-southeast-1`)

---

## 1. Environment Strategy

Maintain strict separation between Development, Preview/Staging, and Production environments so test bookings and commission records never contaminate live business data.

| Environment | Hosting | Supabase Project | Purpose |
| --- | --- | --- | --- |
| **Local Development** | `localhost:3000` | Local Supabase or dedicated `turf-dev` project | Feature development, migration testing, local verification |
| **Preview / Staging** | Vercel Preview Deployments (per PR / branch) | Dedicated `turf-staging` Supabase project | End-to-end QA, RLS verification, admin/owner UAT |
| **Production** | Vercel Production (`main` branch + custom domain) | Dedicated `turf-prod` Supabase project | Live Bangladesh marketplace with automated daily backups |

---

## 2. Environment Variable Matrix

Configure environment variables separately per Vercel scope (**Development**, **Preview**, **Production**):

- **Public (Browser-safe):**
  - `NEXT_PUBLIC_APP_URL` — Exact origin (`https://yourdomain.com` in Production)
  - `NEXT_PUBLIC_APP_NAME`
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` — Restricted by HTTP referrer (`https://yourdomain.com/*`) and limited strictly to Maps JavaScript API / Places API as needed.
- **Server-only (Sensitive — never exposed to browser):**
  - `SUPABASE_SERVICE_ROLE_KEY` — Marked Sensitive in Vercel; used exclusively in server-side admin/system services.
  - `GOOGLE_MAPS_SERVER_API_KEY` — Optional; restricted to Geocoding API only.
  - `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`
  - `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`
  - `SCHEDULE_SECRET` — Unique per environment; authenticates scheduled hold-expiration invocations.

---

## 3. Infrastructure & Region Selection

- **Supabase Region:** `ap-southeast-1` (Singapore) provides the lowest latency to Bangladesh (`Asia/Dhaka`).
- **Vercel Functions Region:** Configure function region close to `sin1` (Singapore) to minimize round-trip database latency between Next.js server functions and Supabase PostgreSQL.
- **Runtime:** Default Node.js 26 LTS on Vercel Fluid Compute (never use deprecated Edge runtime).
- **Scheduled Expiration (Phase 6+):** Use **Vercel Schedules** (`schedules` in `vercel.json`) to run server-side hold expiration every minute so expired 15-minute holds release reliably even if no user has a browser open.

---

## 4. Security, Backups & Rollback Readiness

1. **Secrets Hygiene:** `.gitignore` prevents committing `.env*` files; `src/lib/config/env.server.ts` enforces `server-only` at build time.
2. **Database Migrations:** Apply migrations sequentially to `staging` first, verify RLS and app health, then promote to `production`.
3. **Database Backups:** Enable Supabase Point-in-Time Recovery (PITR) / daily automated backups on the production database prior to Phase 12 launch, and test restoration on staging during Phase 11.
4. **Deployment Rollback:** Use Vercel instant rollback (`vercel rollback` or Vercel Dashboard) for application regressions; avoid destructive backward-incompatible schema drops without a two-step migration.
5. **Monitoring & Health:**
   - Monitor `/api/health` with uptime alerts.
   - Use Vercel Runtime Logs, Observability, and Custom Metrics (`@vercel/functions`) for server error rates and booking/payment latencies.
   - Monitor Supabase connection pool saturation, slow queries, and storage usage.

---

## 5. Initial Vercel Rollout Steps (When Ready to Deploy)

1. Initialize Git and push repository to GitHub/GitLab/Bitbucket.
2. Link project to Vercel (`vercel link` or Vercel Dashboard import).
3. Configure Production & Preview environment variables in Vercel Project Settings.
4. Confirm `npm run build` passes on Vercel and `GET /api/health` returns `200 OK`.
5. Bind custom domain and verify HTTPS certificate + Google Maps HTTP referrer allowlist before public launch in Phase 12.
