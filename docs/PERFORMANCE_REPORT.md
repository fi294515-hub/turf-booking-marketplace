# Performance & Production Load Test Report (Honest Capacity Assessment)

> [!CAUTION]
> **Capacity Verdict — DO NOT CLAIM 1,000 CONCURRENT USER SUPPORT YET.**
> This report replaces an earlier local-only `next start` benchmark (`100` concurrent local clients × 10 requests) that did **not** prove production booking capacity on Vercel + Supabase.
>
> Live production tests against `https://turf-booking-marketplace.vercel.app` (Vercel `sin1` Fluid Compute + Supabase `bcygkeopzjqkfopzibbj` in `ap-southeast-1`, currently **Free / Micro compute: `max_connections = 60`, `shared_buffers = 224MB`, `work_mem = 2184kB`**) exposed real bottlenecks under spike load. Public catalog caching + proxy optimizations eliminated all `500` database crashes and brought `200`-way simultaneous search to `100%` success, **but 1,000-way simultaneous browsing, 50-way owner dashboards, and 100-way mutating booking/payment bursts are NOT yet passed for commercial 1,000-concurrent-user claims.**

**Load Test Harness:** [scripts/load-test-production.mjs](../scripts/load-test-production.mjs)  
**Target Production URL:** `https://turf-booking-marketplace.vercel.app`  
**Deployments Tested:**
- **BEFORE optimization:** `dpl_AmoyDkBxjKp2oVsoLtLBKdz2zecx` (`6062a2fc`)
- **AFTER optimization:** `dpl_A7ZPSwnJ29rVUFNTnoD4wXk7C7xb` (`dc676cd9`) — added Next.js 16 `"use cache"` (`cacheLife("minutes")`, `cacheTag("public-turfs")`) with cookieless `createSupabasePublicClient()`, `React.cache` auth deduplication with zero-cookie short-circuit, and `src/proxy.ts` public fast-path.

---

## 1. Seven-Scenario Production Load Test Matrix

| # | Scenario | Target Workload | Environment | Status | Success / Total | Timeouts (>15s) | HTTP 5xx | p50 | p95 | p99 | Throughput |
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| **1** | **Browsing (BEFORE)** | 1,000 concurrent visitors | Live Vercel Prod (`sin1`) | **FAIL** | Partial | Stalled sockets | **147 DB `500`s** (Vercel logs) | — | — | — | — |
| **1** | **Browsing (AFTER)** | 1,000 concurrent visitors (single-host burst) | Live Vercel Prod (`sin1`) | **PARTIAL / FAIL SLA** | **375 / 1,000** (37.5%) | **625** | **0** (0 Vercel runtime errors) | 15,018 ms | 15,068 ms | 15,074 ms | 65.9 req/s |
| **2** | **Search (BEFORE)** | 200 simultaneous searches + availability | Live Vercel Prod (`sin1`) | **FAIL** | 116 / 200 (58.0%) | 84 | 0 | 339 ms | 15,010 ms | 15,012 ms | 13.3 req/s |
| **2** | **Search (AFTER)** | 200 simultaneous searches + live availability | Live Vercel Prod (`sin1`) | **PASS (0 errors)** | **200 / 200 (100.0%)** | **0** | **0** | **1,660 ms** | **7,241 ms** | **7,278 ms** | **27.4 req/s** |
| **3** | **Booking Attempts** | 100 simultaneous booking attempts | Staging required (`--mode=full`) | **NOT YET VERIFIED** | — | — | — | — | — | — | — |
| **4** | **Same-Slot Contention** | 50 customers competing for 1 slot | Staging required (`--mode=full`) | **NOT YET VERIFIED AT 50-WAY LIVE** *(correctness proven via SQL `EXCLUDE USING gist` + advisory lock tests)* | — | — | — | — | — | — | — |
| **5** | **Owner Dashboard (AFTER)** | 50 concurrent owner refreshes (`/owner/*`) | Live Vercel Prod (`sin1`) | **FAIL SLA** | **28 / 50 (56.0%)** | **22** | **0** (0 Vercel runtime errors) | 14,422 ms | 15,006 ms | 15,006 ms | 3.3 req/s |
| **6** | **Admin Analytics** | Multi-range SQL aggregations (`30d` analytics + reconciliation + integrity) | Live Supabase `ap-southeast-1` | **PASS (DB execution)** | 3-RPC composite pass (`reconciled = true`) | 0 | 0 | 361 ms *(single SQL composite)* | — | — | — |
| **7** | **Payment Evidence** | 100 concurrent evidence submissions | Staging required (`--mode=full`) | **NOT YET VERIFIED** | — | — | — | — | — | — | — |

> **Why Scenarios 3, 4, and 7 are NOT run directly on Live Production:**
> `booking_status_history`, `payment_verification_history`, `commission_ledger`, and `audit_logs` are enforced strictly immutable by PostgreSQL triggers (`prevent_ledger_mutation()`). Running 150+ synthetic write bookings/payments on the live production database would permanently pollute production financial records. Additionally, the current Supabase organization (`Turfers`) is on the **Free tier (`tier_free`)**, which does not support Supabase Database Branching. Provision a dedicated **Staging Supabase project** matching production Pro compute and run:
> ```bash
> node --env-file=.env.staging scripts/load-test-production.mjs \
>   --url=https://<staging-preview>.vercel.app \
>   --mode=full --allow-mutations
> ```

---

## 2. Database, Lock Contention & Resource Telemetry (Measured Live)

Sampled directly from Supabase PostgreSQL (`pg_stat_activity`, `pg_locks`, `pg_stat_database`) and Vercel Observability (`get_runtime_errors`) during the live production benchmarks:

| Telemetry Metric | Baseline (Idle) | Peak During Load | Limit / Notes |
|---|---:|---:|---|
| PostgreSQL `max_connections` | 60 | 60 | **Supabase Free / Micro compute ceiling** |
| Active DB Sessions (`pg_stat_activity`) | 15 | **30** (50% of ceiling during BEFORE burst) / **25** (AFTER) | No connection exhaustion observed in read-only tests, but little headroom left for 100-way writes |
| Lock Waits (`wait_event_type = 'Lock'`) | 0 | **0** | No lock contention during read-only tests |
| Ungranted Locks (`pg_locks`) | 0 | **0** | — |
| Database Deadlocks (`pg_stat_database`) | 0 | **0** | — |
| Shared Buffer Cache Hit Ratio | 99.95% | **99.95%** | `shared_buffers = 224MB`, `work_mem = 2184kB` |
| Vercel Runtime Errors (BEFORE PR #11) | 0 | **147** (`AppError` DB 500s on `/`, `/turfs`, `/turfs/[slug]`) + **4** (`409` Auth refresh conflict) | **Fixed in PR #11** |
| Vercel Runtime Errors (AFTER PR #11) | 0 | **0** | Verified via `get_runtime_errors` over live run window |
| Load Generator Process (`scripts/load-test-production.mjs`) | 42 MB RSS | 227 MB RSS peak (1,000-way), 1.9s user CPU | Single Windows workstation client over public internet (~200–350 ms WAN RTT to `sin1`) |

*Note on Server CPU/RAM Visibility:* Supabase Free/Micro tier does not expose raw host OS CPU% or memory% via SQL; host CPU/RAM saturation must be observed in **Supabase Dashboard → Reports → Database Health** and **Vercel Dashboard → Observability** during staging Pro load runs.

---

## 3. Root-Cause Bottlenecks Identified & Fixes Status

### Fixed in PR #11 (Verified Live)
1. **Uncached Public Catalog Slamming Postgres (147 `500` errors eliminated):**
   - `getHomepageMarketplaceData()`, `searchApprovedTurfs()`, and `getApprovedTurfBySlug()` in [turf-discovery.service.ts](../src/services/turf-discovery.service.ts) now use Next.js 16 `"use cache"` (`cacheLife("minutes")`, `cacheTag("public-turfs")`) with strictly anonymous, cookieless [public.ts](../src/lib/supabase/public.ts), invalidated on admin/owner turf changes via `revalidateTag("public-turfs", "max")`.
   - `getTurfDateAvailabilityPreview()` remains **100% live and uncached** so availability is never stale.
2. **Anonymous Auth Round-Trips on Every Public Request (Eliminated):**
   - [proxy.ts](../src/proxy.ts) now fast-paths public unauthenticated traffic (zero `sb-*` cookies) and public read-only `/api/turfs*` GET endpoints without calling `supabase.auth.getUser()`.
   - [auth-context.service.ts](../src/services/auth-context.service.ts) wraps `getCurrentUserContext()` in `React.cache` with a zero-cookie short-circuit, cutting anonymous auth lookups from 3/page to 0 and authenticated lookups from 3/page to 1.

3. **Read-Only Dashboard Sweep Stampede Mitigation (Implemented in PR #12):**
   - `listOwnerBookings()`, `listCustomerBookings()`, `listAllBookingsForAdmin()`, `getOwnerOverviewMetrics()`, and `getAdminAnalyticsReport()` now invoke `runBookingExpirationSweepIfStale(30_000)` (coalesced in-flight promise + 30s per-instance debounce) instead of firing 50 simultaneous `engine_expire_overdue_bookings()` write scans on concurrent dashboard refreshes. Write paths and availability remain zero-delay on demand.

### Remaining Bottlenecks Blocking a 1,000-Concurrent-User Claim
1. **Owner Dashboard Multi-Query Fan-Out on Supabase Micro (Scenario 5: 44% timeout at 50 concurrent refreshes prior to sweep coalescing):**
   - Re-test Scenario 5 after PR #12 and consolidate owner overview queries into a single SQL RPC if p95 remains above 2,500 ms on Pro compute.
2. **Supabase Free / Micro Compute Ceiling (`max_connections = 60`, `224MB shared_buffers`):**
   - Micro compute is suitable for initial soft launch (~50–150 concurrent users), **not** 1,000 simultaneous active users. Upgrade to **Supabase Pro (Small or Medium compute)** + **PITR** before scaling marketing campaigns.
3. **Upstash Redis Not Yet Provisioned in Production:**
   - [rate-limit.ts](../src/lib/security/rate-limit.ts) already supports Upstash Redis REST, but currently falls back to Supabase PostgreSQL (`engine_check_rate_limit`). Provisioning `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` removes rate-limit write transactions from PostgreSQL during booking and payment spikes.
4. **Distributed Load Generation Required for True 1,000-Visitor Validation:**
   - Firing 1,000 simultaneous TLS handshakes from a single Windows workstation hits client/NAT socket limits and single-IP edge queuing (`625` timeouts at 15s despite `0` Vercel runtime errors). Final 1,000-visitor validation should run from a distributed load generator (e.g., k6 Cloud / multi-region workers) against **Vercel Pro + Supabase Pro** staging.

---

## 4. Prerequisites Before Claiming 1,000 Concurrent Users

Do **not** advertise or claim 1,000-concurrent-user capacity until all 5 gates below are verified with recorded evidence:

1. Provision a dedicated **Staging Supabase project** (Pro / Small+ compute) and Vercel Preview target.
2. Configure **Upstash Redis** (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) to offload distributed rate limiting from Postgres.
3. Decouple synchronous `runBookingExpirationSweep()` writes from owner/customer read-only dashboard loads.
4. Run all 7 scenarios in [scripts/load-test-production.mjs](../scripts/load-test-production.mjs) (`--mode=full --allow-mutations`) plus a distributed k6 1,000-visitor browsing test and record **0 HTTP 5xx, 0 timeouts, p95 < 1,500 ms (browsing/search) / < 2,500 ms (booking/payment), exact 1 winner / 49 conflicts on 50-way contention, 0 duplicate records, and < 70% DB connection & CPU utilization**.
5. Upgrade Production Supabase to **Pro + PITR** and log a passing quarterly restoration drill in `/admin/security`.
