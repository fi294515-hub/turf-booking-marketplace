# Phase 11 — Security Audit, RLS & Functional Test Report

**Product:** TurfBD Marketplace (Bangladesh · `Asia/Dhaka` UTC+6)  
**Database:** Live Supabase PostgreSQL (`bcygkeopzjqkfopzibbj`, `ap-southeast-1`, 16 migrations applied)  
**Framework:** Next.js `16.5.3` (App Router + Turbopack + `cacheComponents: true`)  

---

## 1. Security Checklist & Verification Results

| Control | Implementation | Verification Result |
|---|---|---|
| **Server-side RBAC** | `requireRole()` / `requireAuth()` in [auth-context.service.ts](../src/services/auth-context.service.ts) backed by `supabase.auth.getUser()` + `public.users.role`; never trusts client headers or JWT `user_metadata` | **PASS** — All 19 protected APIs return `401 UNAUTHORIZED` before body/param parsing; all 16 role portals return `307` redirect to role login |
| **Row Level Security (RLS)** | Enabled on all 26 `public` tables with single-policy-per-action rules and `private` schema helpers | **PASS** — Supabase Security Advisor reports **0 warnings** (`lints: []`) |
| **Role & Approval Escalation Prevention** | Column-level PostgreSQL privileges + `service_role`-only RPCs block customers from editing `users.role` and owners from editing `turfs.approval_status` | **PASS** — Live PostgreSQL test confirmed `42501 insufficient_privilege` on both attacks |
| **Cross-Tenant Data Isolation** | Customer A cannot query Customer B bookings, `owner_profiles`, `commission_ledger`, or `audit_logs`; Owner A cannot query Owner B bookings or ledger rows | **PASS** — Verified live under `SET LOCAL ROLE authenticated` with `request.jwt.claim.sub` |
| **Secret Exposure Audit** | Automated scan of all 31 `"use client"` files for `SUPABASE_SERVICE_ROLE_KEY`, `SCHEDULE_SECRET`, `CRON_SECRET`, `GOOGLE_MAPS_SERVER_API_KEY`, `EMAIL_API_KEY`, `SMS_API_KEY`, `createSupabaseAdminClient` | **PASS** — **0 hits** across all client components |
| **Security Headers** | Configured in [next.config.ts](../next.config.ts): `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false` | **PASS** — Verified on live HTTP responses |
| **Rate Limiting** | Server-side sliding-window limiter in [rate-limit.ts](../src/lib/security/rate-limit.ts) wired into `/api/auth/{login,register,forgot-password}`, `/api/bookings`, `/api/payments/submit`, `/api/reviews`, `/api/reviews/report` | **PASS** — Verified live HTTP `429 RATE_LIMITED` + `Retry-After` header on login burst |
| **SQLi / PostgREST / XSS Input Hardening** | Zod schemas on all inputs + strict Unicode allowlist `sanitizeLikePattern()` in [turf-discovery.service.ts](../src/services/turf-discovery.service.ts) + HTML escaping in Google Maps InfoWindows + RFC-4180 CSV formula neutralization | **PASS** — Fixed PostgREST `;` delimiter parse error found during Phase 11 testing; all injection payloads return safe `200`/`400` (zero `5xx`) |
| **File Upload Validation** | Magic-byte inspection (JPEG/PNG/WebP), 5 MB cap, private `payment-evidence` bucket with 5-minute signed URLs | **PASS** — Verified in Phases 5 & 7 |
| **Scheduled Job Authentication** | Constant-time `timingSafeEqual` Bearer check (`SCHEDULE_SECRET` / `CRON_SECRET`) on `/api/schedules/expire-bookings` and `/api/schedules/booking-reminders` | **PASS** — Unauthenticated calls return `401` |

---

## 2. Booking Integrity & Concurrency Test Matrix (Live PostgreSQL)

All 10 transactional database scenarios executed against live Supabase PostgreSQL and rolled back cleanly:

| # | Scenario | Expected Outcome | Result |
|---|---|---|---|
| 1 | Two customers request the exact same turf slot | 2nd request rejected by `bookings_no_overlapping_active_slots` (`23P01`) | **PASS** |
| 2 | Partial overlap (`16:30–17:30` vs `16:00–17:00`) | Rejected by `btree_gist` exclusion constraint (`23P01`) | **PASS** |
| 3 | Duplicate idempotent booking request (`same idempotency_key`) | Returns original booking with `was_idempotent_replay = true`, zero duplicate rows | **PASS** |
| 4 | Owner raises `base_price_bdt` (`৳2,000` → `৳3,500`) after request | Existing booking retains `price_snapshot_bdt = 2000.00` | **PASS** |
| 5 | Owner attempts to accept after `owner_response_deadline_at` passed | Rejected (`22023`); `engine_expire_overdue_bookings()` releases slot hold for next customer | **PASS** |
| 6 | Customer submits payment after `payment_deadline_at` passed | Rejected (`22023`) | **PASS** |
| 7 | Customer requests cancellation during `payment_verification_pending` | Booking enters `cancellation_requested`; owner cannot verify payment (`22023`) | **PASS** |
| 8 | Cross-customer RLS isolation (`authenticated` role) | Customer A sees `0` rows of Customer B bookings, `0` `owner_profiles`, `0` `audit_logs` | **PASS** |
| 9 | Customer attempts `UPDATE public.users SET role = 'admin'` | Blocked with `42501 insufficient_privilege` | **PASS** |
| 10 | Owner attempts `UPDATE public.turfs SET approval_status = 'approved'` | Blocked with `42501 insufficient_privilege` | **PASS** |

---

## 3. Automated Test Runner

Re-run the full HTTP security & load verification suite against any running instance:

```bash
node scripts/phase11-verify.mjs http://127.0.0.1:3116
```

All 14 automated HTTP security/functional test groups passed (including `GET /api/health?deep=1` live PostgreSQL connectivity check).
