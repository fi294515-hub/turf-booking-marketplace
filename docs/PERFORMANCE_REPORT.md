# Phase 11 — Performance & Load Test Report

**Test Script:** [scripts/phase11-verify.mjs](../scripts/phase11-verify.mjs)  
**Target Build:** Next.js `16.5.3` Production Server (`next start`, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)  
**Database:** Live Supabase PostgreSQL (`bcygkeopzjqkfopzibbj`, region `ap-southeast-1`)  

---

## 1. 1,000-Request Concurrent Browsing Benchmark (Measured Results)

Simulated **100 concurrent virtual users × 10 sequential requests each = 1,000 total HTTP requests** across public marketplace discovery, policy pages, authentication views, and health endpoints (`/`, `/turfs`, `/api/health`, `/privacy`, `/terms`, `/cancellation-policy`, `/login`, `/register`):

| Metric | Measured Value |
|---|---|
| Total Requests | **1,000** |
| Concurrent Clients | **100** |
| Successful Responses (`2xx` / `3xx`) | **1,000 / 1,000 (100.0%)** |
| HTTP `5xx` Server Errors | **0 (0.0%)** |
| Network / Timeout Errors | **0 (0.0%)** |
| Total Elapsed Duration | **6,052 ms** |
| Sustained Throughput | **165.2 req/s** |
| Median Latency (`p50`) | **308 ms** |
| `p95` Latency | **1,464 ms** |
| `p99` Latency | **1,534 ms** |
| Max Latency | **1,544 ms** |
| Live DB Deep Health Probe (`/api/health?deep=1`) | **278 ms** (local workstation → Singapore `ap-southeast-1`) |

> **Environment Note:** This benchmark ran on a single local Windows Node.js process querying Supabase `ap-southeast-1` over the public internet (~150–250 ms round-trip network latency). Deploying Next.js to Vercel's Singapore (`sin1`) region co-locates Fluid Compute functions with Supabase `ap-southeast-1`, reducing database RTT dramatically. Do not extrapolate beyond this measured workload without running a production-region load test.

---

## 2. Database & Query Optimization Audit

- **Supabase Performance Advisor:**
  - `unindexed_foreign_keys`: **0**
  - `auth_rls_initplan`: **0**
  - `multiple_permissive_policies`: **0**
  - `unused_index`: 1 (expected on pre-launch empty tables)
- **Pagination & Bounds:** All admin/owner/customer listing queries enforce `.limit(...)` or server-side `.range(from, to)` pagination.
- **Zero-Network Font Stack:** Uses deterministic system font stacks so page rendering does not block on external font CDNs under slow Bangladesh mobile networks.
- **Caching Safety:** Public static/PPR shells prerender via Next.js Cache Components (`97/97` routes compiled cleanly); all authenticated/private routes and APIs strictly emit `Cache-Control: private, no-store` so private booking and payment records are never cached across users.

---

## 3. Scaling Recommendations Beyond Initial ~1,000-User Target

1. **Distributed Rate Limiting (Implemented):** [rate-limit.ts](../src/lib/security/rate-limit.ts) enforces shared distributed rate limiting across all Vercel serverless instances using **Upstash Redis REST** (when `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are set) with **Supabase PostgreSQL (`engine_check_rate_limit`)** as the shared distributed store, failing closed in production. Per-account/per-user buckets are paired with CGNAT-safe shared-IP ceilings across login, admin login, registration, password reset, bookings, payment evidence uploads, and reviews.
2. **Vercel Region Pinning:** Configure Vercel Function region to `sin1` (Singapore) to minimize latency to both Bangladesh users and Supabase `ap-southeast-1`.
3. **Database Connection Pooling:** Continue using Supabase's Supavisor transaction pooler for serverless connections and enable Supabase Pro PITR backups before onboarding high-volume commercial arenas.
