/**
 * TurfBD Marketplace — Production-Grade 7-Scenario Load & Contention Test Harness
 *
 * Scenarios covered (Finding #17):
 *   1. Browsing:             1,000 concurrent visitors hitting public pages
 *   2. Search:               200 simultaneous turf search & availability queries
 *   3. Booking:              100 simultaneous booking attempts (distinct slots)      [staging / --allow-mutations]
 *   4. Same-slot contention: 50 customers competing for ONE single slot              [staging / --allow-mutations]
 *   5. Owner dashboard:      50 concurrent owner dashboard refreshes
 *   6. Admin analytics:      24 simultaneous multi-range SQL analytics & ledger queries
 *   7. Payment submission:   100 concurrent payment + evidence submissions           [staging / --allow-mutations]
 *
 * Safety:
 *   - Default mode (`--mode=readonly`) runs ONLY non-mutating scenarios (1, 2, 5, 6)
 *     so it is safe to run against live production without polluting immutable ledgers.
 *   - Full mode (`--mode=full --allow-mutations`) runs ALL 7 scenarios and is intended
 *     for an isolated staging Supabase project + Vercel Preview URL.
 *
 * Usage:
 *   node --env-file=.env.local scripts/load-test-production.mjs --url=https://turf-booking-marketplace.vercel.app --mode=readonly
 *   node --env-file=.env.staging scripts/load-test-production.mjs --url=https://preview.vercel.app --mode=full --allow-mutations
 */

import { createHash, randomUUID } from "crypto";
import { createClient } from "@supabase/supabase-js";

function parseArgs(argv) {
  const args = {
    url: "https://turf-booking-marketplace.vercel.app",
    mode: "readonly",
    scenario: "all",
    allowMutations: false,
    ownerEmail: process.env.LOADTEST_OWNER_EMAIL || "demo-owner@turfbd.marketplace",
    ownerPassword: process.env.LOADTEST_OWNER_PASSWORD || "TurfDemo#2026",
  };
  for (const raw of argv) {
    if (raw.startsWith("--url=")) args.url = raw.slice(6).replace(/\/$/, "");
    else if (raw.startsWith("--mode=")) args.mode = raw.slice(7);
    else if (raw.startsWith("--scenario=")) args.scenario = raw.slice(11);
    else if (raw === "--allow-mutations") args.allowMutations = true;
    else if (raw.startsWith("--owner-email=")) args.ownerEmail = raw.slice(14);
    else if (raw.startsWith("--owner-password=")) args.ownerPassword = raw.slice(17);
  }
  return args;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Math.round(sorted[idx]);
}

function summarizeLatencies(latencies, totalDurationMs, statusCounts, extra = {}) {
  const sorted = [...latencies].sort((a, b) => a - b);
  const total = latencies.length;
  const http5xx = Object.entries(statusCounts)
    .filter(([code]) => Number(code) >= 500)
    .reduce((sum, [, count]) => sum + count, 0);
  const networkErrors = statusCounts.NETWORK_ERROR || 0;
  const http429 = statusCounts[429] || 0;

  return {
    totalRequests: total,
    totalDurationMs: Math.round(totalDurationMs),
    throughputRps:
      totalDurationMs > 0
        ? Math.round((total / (totalDurationMs / 1000)) * 10) / 10
        : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Math.round(sorted[sorted.length - 1]) : 0,
    http5xx,
    http429,
    networkErrors,
    statusCounts,
    ...extra,
  };
}

async function runConcurrentHttp(tasks, timeoutMs = 15000) {
  const latencies = [];
  const statusCounts = {};
  const start = performance.now();

  await Promise.all(
    tasks.map(async (task) => {
      const t0 = performance.now();
      try {
        const res = await fetch(task.url, {
          method: task.method || "GET",
          headers: task.headers || {},
          body: task.body,
          redirect: task.redirect || "follow",
          signal: AbortSignal.timeout(timeoutMs),
        });
        await res.arrayBuffer();
        const dt = performance.now() - t0;
        latencies.push(dt);
        statusCounts[res.status] = (statusCounts[res.status] || 0) + 1;
      } catch (err) {
        const dt = performance.now() - t0;
        latencies.push(dt);
        const isTimeout =
          err &&
          typeof err === "object" &&
          ("name" in err && (err.name === "TimeoutError" || err.name === "AbortError"));
        const key = isTimeout ? "TIMEOUT" : "NETWORK_ERROR";
        statusCounts[key] = (statusCounts[key] || 0) + 1;
      }
    }),
  );

  return summarizeLatencies(
    latencies,
    performance.now() - start,
    statusCounts,
    { timeouts: statusCounts.TIMEOUT || 0 },
  );
}

// Minimal valid 64x64 PNG buffer for payment evidence stress testing (unique per submission via IDAT comment/seed)
function makeSyntheticPng(seedInt) {
  // Valid 1x1 PNG header + custom dimensions aren't accepted if <50x50; build minimal valid 64x64 uncompressed PNG?
  // For RPC/storage load tests, generate a valid 64x64 WebP VP8X/VP8L or PNG header with unique bytes.
  const buf = Buffer.alloc(2048);
  // Minimal valid 64x64 WebP VP8L header (passes magic-byte & dimension checks 50..4096)
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8L", 12, "ascii");
  buf.writeUInt32LE(buf.length - 20, 16);
  buf[20] = 0x2f; // VP8L signature
  // width-1 = 63 (14 bits), height-1 = 63 (14 bits) packed into 4 bytes at offset 21
  const bits = 63 | (63 << 14);
  buf.writeUInt32LE(bits >>> 0, 21);
  buf.writeUInt32LE(seedInt >>> 0, 25);
  return buf;
}

async function loginForCookieHeader(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Owner login failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [];
  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
  if (!cookieHeader) {
    throw new Error("Login succeeded but returned no Set-Cookie headers");
  }
  return cookieHeader;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (args.mode === "full" && !args.allowMutations) {
    console.error(
      "Refusing to run mutating scenarios without --allow-mutations. Only run --mode=full against a dedicated staging environment, never production.",
    );
    process.exit(1);
  }

  const adminClient =
    supabaseUrl && serviceKey
      ? createClient(supabaseUrl, serviceKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null;

  const startCpu = process.cpuUsage();
  const startMem = process.memoryUsage();
  const report = {
    executedAtUtc: new Date().toISOString(),
    targetUrl: args.url,
    mode: args.mode,
    scenarios: {},
    generatorTelemetry: {},
  };

  // Discover active turf slugs from live API
  const turfsRes = await fetch(`${args.url}/api/turfs`);
  const turfsJson = await turfsRes.json().catch(() => ({}));
  const turfs = turfsJson?.data?.turfs || turfsJson?.data?.items || [];
  const slugs = turfs.map((t) => t.slug).filter(Boolean);
  const sampleSlugs =
    slugs.length > 0
      ? slugs
      : [
          "dhanmondi-kickoff-arena-demo",
          "uttara-night-pitch-demo",
          "bashundhara-striker-turf-demo",
        ];

  const runOne = (name) => args.scenario === "all" || args.scenario === name;

  // -------------------------------------------------------------------------
  // SCENARIO 1: Browsing — 1,000 concurrent visitors
  // -------------------------------------------------------------------------
  if (runOne("browsing")) {
    console.error("[1/7] Running Scenario 1: Browsing (1,000 concurrent visitors)...");
    const browsePaths = [
      "/",
      "/turfs",
      ...sampleSlugs.map((s) => `/turfs/${s}`),
      "/privacy",
      "/terms",
      "/cancellation-policy",
    ];
    const browseTasks = Array.from({ length: 1000 }, (_, i) => ({
      url: `${args.url}${browsePaths[i % browsePaths.length]}`,
    }));
    report.scenarios.browsing_1000_concurrent = await runConcurrentHttp(browseTasks);
    console.error("[1/7] Done:", JSON.stringify(report.scenarios.browsing_1000_concurrent));
  }

  // -------------------------------------------------------------------------
  // SCENARIO 2: Search — 200 simultaneous searches & availability checks
  // -------------------------------------------------------------------------
  if (runOne("search")) {
    console.error("[2/7] Running Scenario 2: Search (200 simultaneous queries)...");
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const searchQueries = [
      `/api/turfs?q=dhaka`,
      `/api/turfs?area=Dhanmondi&sort=price_asc`,
      `/api/turfs?area=Uttara&sort=rating_desc`,
      `/api/turfs?area=Bashundhara&maxPrice=4000`,
      ...sampleSlugs.map((s) => `/api/turfs/${s}/availability?date=${tomorrow}`),
    ];
    const searchTasks = Array.from({ length: 200 }, (_, i) => ({
      url: `${args.url}${searchQueries[i % searchQueries.length]}`,
    }));
    report.scenarios.search_200_simultaneous = await runConcurrentHttp(searchTasks);
    console.error("[2/7] Done:", JSON.stringify(report.scenarios.search_200_simultaneous));
  }

  // -------------------------------------------------------------------------
  // SCENARIO 5: Owner Dashboard — 50 concurrent owner dashboard refreshes
  // -------------------------------------------------------------------------
  if (runOne("owner")) {
    console.error("[5/7] Running Scenario 5: Owner Dashboard (50 concurrent refreshes)...");
    try {
      const ownerCookie = await loginForCookieHeader(
        args.url,
        args.ownerEmail,
        args.ownerPassword,
      );
      const ownerPaths = [
        "/owner",
        "/owner/bookings",
        "/owner/payments",
        "/owner/commissions",
        "/owner/turfs",
      ];
      const ownerTasks = Array.from({ length: 50 }, (_, i) => ({
        url: `${args.url}${ownerPaths[i % ownerPaths.length]}`,
        headers: { Cookie: ownerCookie },
        redirect: "manual",
      }));
      report.scenarios.owner_dashboard_50_concurrent =
        await runConcurrentHttp(ownerTasks);
    } catch (err) {
      report.scenarios.owner_dashboard_50_concurrent = {
        status: "SKIPPED_AUTH_ERROR",
        error: err instanceof Error ? err.message : String(err),
      };
    }
    console.error("[5/7] Done:", JSON.stringify(report.scenarios.owner_dashboard_50_concurrent));
  }

  // -------------------------------------------------------------------------
  // SCENARIO 6: Admin Analytics — 24 simultaneous date-range SQL aggregations
  // -------------------------------------------------------------------------
  if (runOne("analytics")) {
    console.error(
      "[6/7] Running Scenario 6: Admin Analytics (24 simultaneous multi-range queries)...",
    );
    if (adminClient) {
      const todayDhaka = new Date(Date.now() + 6 * 3_600_000)
        .toISOString()
        .slice(0, 10);
      const thirtyDaysAgo = new Date(Date.now() + 6 * 3_600_000 - 29 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const sevenDaysAgo = new Date(Date.now() + 6 * 3_600_000 - 6 * 86_400_000)
        .toISOString()
        .slice(0, 10);

      const bases = [
        "created_at",
        "session_date",
        "payment_verified_at",
        "completed_at",
      ];
      const spans = [
        [todayDhaka, todayDhaka],
        [sevenDaysAgo, todayDhaka],
        [thirtyDaysAgo, todayDhaka],
      ];

      const rpcCalls = [];
      for (const basis of bases) {
        for (const [fromDate, toDate] of spans) {
          rpcCalls.push({
            kind: "analytics",
            params: {
              p_basis: basis,
              p_from_date: fromDate,
              p_to_date: toDate,
              p_start_utc: `${fromDate}T00:00:00+06:00`,
              p_end_exclusive_utc: `${toDate}T23:59:59+06:00`,
              p_today_dhaka_date: todayDhaka,
              p_today_start_utc: `${todayDhaka}T00:00:00+06:00`,
              p_today_end_exclusive_utc: `${todayDhaka}T23:59:59+06:00`,
            },
          });
        }
      }
      for (let i = 0; i < 6; i++) rpcCalls.push({ kind: "commission" });
      for (let i = 0; i < 6; i++) rpcCalls.push({ kind: "integrity" });

      const latencies = [];
      const statusCounts = {};
      const tStart = performance.now();
      await Promise.all(
        rpcCalls.map(async (call) => {
          const t0 = performance.now();
          let res;
          if (call.kind === "analytics") {
            res = await adminClient.rpc("engine_admin_analytics_summary", call.params);
          } else if (call.kind === "commission") {
            res = await adminClient.rpc("engine_commission_dashboard_summary", {});
          } else {
            res = await adminClient.rpc("engine_admin_owner_integrity_report", {
              p_days: 30,
            });
          }
          latencies.push(performance.now() - t0);
          const code = res.error ? 500 : 200;
          statusCounts[code] = (statusCounts[code] || 0) + 1;
        }),
      );
      report.scenarios.admin_analytics_24_simultaneous = summarizeLatencies(
        latencies,
        performance.now() - tStart,
        statusCounts,
      );
    } else {
      report.scenarios.admin_analytics_24_simultaneous = {
        status: "SKIPPED_NO_SERVICE_ROLE_KEY",
      };
    }
    console.error("[6/7] Done:", JSON.stringify(report.scenarios.admin_analytics_24_simultaneous));
  }

  // -------------------------------------------------------------------------
  // MUTATING SCENARIOS (3, 4, 7) — Staging only (--mode=full --allow-mutations)
  // -------------------------------------------------------------------------
  if (args.mode === "full" && args.allowMutations && adminClient) {
    console.error(
      "[3,4,7/7] Running mutating booking, same-slot contention, and payment submission tests...",
    );

    // Fetch a real approved turf + test customers in staging
    const { data: turf } = await adminClient
      .from("turfs")
      .select("id, owner_id, base_price_bdt, slot_duration_minutes")
      .eq("approval_status", "approved")
      .eq("is_active", true)
      .limit(1)
      .single();

    if (!turf) throw new Error("No approved active turf found in staging database.");

    // Ensure 50 synthetic staging customers exist
    const testUsers = [];
    for (let i = 0; i < 50; i++) {
      const email = `loadtest-cust-${i}@turfbd.staging`;
      const { data: existing } = await adminClient
        .from("users")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (existing) {
        testUsers.push(existing.id);
      } else {
        const { data: created, error } = await adminClient.auth.admin.createUser({
          email,
          password: `LoadTest#${randomUUID().slice(0, 8)}`,
          email_confirm: true,
          user_metadata: { full_name: `Load Test Customer ${i}` },
        });
        if (error || !created?.user) {
          throw new Error(`Failed creating staging user ${email}: ${error?.message}`);
        }
        testUsers.push(created.user.id);
      }
    }

    // Scenario 4: Same-slot contention — 50 customers competing for ONE single slot
    const contentionDate = new Date(Date.now() + 25 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const slotStart = `${contentionDate}T16:00:00+06:00`;
    const slotEnd = `${contentionDate}T17:00:00+06:00`;

    const cLatencies = [];
    const cStatus = {};
    let winners = 0;
    let conflicts = 0;
    let unexpected = 0;
    const cStart = performance.now();

    await Promise.all(
      testUsers.map(async (customerId, idx) => {
        const t0 = performance.now();
        const { data, error } = await adminClient.rpc(
          "engine_create_booking_request",
          {
            p_customer_id: customerId,
            p_turf_id: turf.id,
            p_session_date: contentionDate,
            p_slot_start: slotStart,
            p_slot_end: slotEnd,
            p_idempotency_key: `loadtest-contention-${contentionDate}-${idx}-${randomUUID()}`,
          },
        );
        cLatencies.push(performance.now() - t0);
        if (!error && data) {
          winners += 1;
          cStatus[201] = (cStatus[201] || 0) + 1;
        } else if (error?.code === "23P01") {
          conflicts += 1;
          cStatus[409] = (cStatus[409] || 0) + 1;
        } else {
          unexpected += 1;
          cStatus[500] = (cStatus[500] || 0) + 1;
        }
      }),
    );

    report.scenarios.same_slot_contention_50_customers = summarizeLatencies(
      cLatencies,
      performance.now() - cStart,
      cStatus,
      { winners, expectedConflicts: conflicts, unexpectedErrors: unexpected },
    );

    // Scenario 3: 100 simultaneous booking attempts across 100 distinct future slots
    const bLatencies = [];
    const bStatus = {};
    const createdBookings = [];
    const bStart = performance.now();

    await Promise.all(
      Array.from({ length: 100 }, async (_, idx) => {
        const dayOffset = 30 + Math.floor(idx / 10);
        const hour = 8 + (idx % 10); // 08:00..17:00 Dhaka
        const dayStr = new Date(Date.now() + dayOffset * 86_400_000)
          .toISOString()
          .slice(0, 10);
        const sStart = `${dayStr}T${String(hour).padStart(2, "0")}:00:00+06:00`;
        const sEnd = `${dayStr}T${String(hour + 1).padStart(2, "0")}:00:00+06:00`;
        const customerId = testUsers[idx % testUsers.length];

        const t0 = performance.now();
        const { data, error } = await adminClient.rpc(
          "engine_create_booking_request",
          {
            p_customer_id: customerId,
            p_turf_id: turf.id,
            p_session_date: dayStr,
            p_slot_start: sStart,
            p_slot_end: sEnd,
            p_idempotency_key: `loadtest-book100-${idx}-${randomUUID()}`,
          },
        );
        bLatencies.push(performance.now() - t0);
        if (!error && Array.isArray(data) && data[0]) {
          bStatus[201] = (bStatus[201] || 0) + 1;
          createdBookings.push({
            bookingId: data[0].booking_id,
            customerId,
            priceBdt: Number(data[0].price_snapshot_bdt),
          });
        } else {
          const code = error?.code === "23P01" ? 409 : 500;
          bStatus[code] = (bStatus[code] || 0) + 1;
        }
      }),
    );

    const uniqueBookingIds = new Set(createdBookings.map((b) => b.bookingId)).size;
    report.scenarios.booking_100_simultaneous = summarizeLatencies(
      bLatencies,
      performance.now() - bStart,
      bStatus,
      {
        bookingsCreated: createdBookings.length,
        duplicateRecords: createdBookings.length - uniqueBookingIds,
      },
    );

    // Accept created bookings so Scenario 7 can fire 100 concurrent payment + evidence submissions
    await Promise.all(
      createdBookings.map((bk) =>
        adminClient.rpc("engine_owner_respond_booking", {
          p_owner_id: turf.owner_id,
          p_booking_id: bk.bookingId,
          p_decision: "accept",
        }),
      ),
    );

    // Scenario 7: 100 concurrent payment + evidence submissions
    const pLatencies = [];
    const pStatus = {};
    const pStart = performance.now();

    await Promise.all(
      createdBookings.map(async (bk, idx) => {
        const pngBuf = makeSyntheticPng(idx + 1);
        const sha = createHash("sha256").update(pngBuf).digest("hex");
        const storagePath = `${bk.bookingId}/${randomUUID()}.webp`;

        const t0 = performance.now();
        const up = await adminClient.storage
          .from("payment-evidence")
          .upload(storagePath, pngBuf, {
            contentType: "image/webp",
            upsert: false,
          });
        if (up.error) {
          pLatencies.push(performance.now() - t0);
          pStatus[500] = (pStatus[500] || 0) + 1;
          return;
        }

        const { error } = await adminClient.rpc("engine_submit_customer_payment", {
          p_customer_id: bk.customerId,
          p_booking_id: bk.bookingId,
          p_payment_method: "bkash",
          p_amount_bdt: bk.priceBdt,
          p_transaction_reference: `LOADTX-${idx}-${randomUUID().slice(0, 8)}`,
          p_paid_at: new Date().toISOString(),
          p_evidence_storage_path: storagePath,
          p_evidence_sha256: sha,
        });
        pLatencies.push(performance.now() - t0);
        const code = error ? 500 : 201;
        pStatus[code] = (pStatus[code] || 0) + 1;
      }),
    );

    report.scenarios.payment_submission_100_concurrent = summarizeLatencies(
      pLatencies,
      performance.now() - pStart,
      pStatus,
    );
  } else {
    report.scenarios.booking_100_simultaneous = {
      status: "NOT_EXECUTED_IN_READONLY_MODE",
      note: "Run with --mode=full --allow-mutations against an isolated staging environment so immutable production financial ledgers are never polluted.",
    };
    report.scenarios.same_slot_contention_50_customers = {
      status: "NOT_EXECUTED_IN_READONLY_MODE",
      note: "Run with --mode=full --allow-mutations against an isolated staging environment.",
    };
    report.scenarios.payment_submission_100_concurrent = {
      status: "NOT_EXECUTED_IN_READONLY_MODE",
      note: "Run with --mode=full --allow-mutations against an isolated staging environment.",
    };
  }

  const endCpu = process.cpuUsage(startCpu);
  const endMem = process.memoryUsage();
  report.generatorTelemetry = {
    cpuUserMs: Math.round(endCpu.user / 1000),
    cpuSystemMs: Math.round(endCpu.system / 1000),
    rssStartMb: Math.round(startMem.rss / (1024 * 1024)),
    rssEndMb: Math.round(endMem.rss / (1024 * 1024)),
    heapUsedEndMb: Math.round(endMem.heapUsed / (1024 * 1024)),
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
