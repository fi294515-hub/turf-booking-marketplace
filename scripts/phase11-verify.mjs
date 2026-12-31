/**
 * Phase 11 — Automated Security, Functional & 1,000-Request Load Verification Suite
 *
 * Usage:
 *   node scripts/phase11-verify.mjs http://127.0.0.1:3116
 *
 * Zero external dependencies (uses Node.js built-in fetch).
 */

const baseUrl = process.argv[2] || "http://127.0.0.1:3116";

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

async function runSecurityAndFunctionalChecks() {
  const results = [];

  async function check(name, fn) {
    const start = performance.now();
    await fn();
    results.push({ name, status: "PASS", ms: Math.round(performance.now() - start) });
  }

  // 1. Health & Security Headers
  await check("GET /api/health returns 200 + strict security headers", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assert(body.status === "ok", `Expected ok status, got ${body.status}`);
    assert(res.headers.get("x-content-type-options") === "nosniff", "Missing nosniff");
    assert(res.headers.get("x-frame-options") === "DENY", "Missing X-Frame-Options: DENY");
    assert(
      res.headers.get("referrer-policy") === "strict-origin-when-cross-origin",
      "Missing Referrer-Policy",
    );
    assert(
      (res.headers.get("strict-transport-security") || "").includes("max-age="),
      "Missing HSTS",
    );
    assert(
      (res.headers.get("content-security-policy") || "").includes("frame-ancestors 'none'"),
      "Missing CSP frame-ancestors 'none'",
    );
    assert(!res.headers.get("x-powered-by"), "X-Powered-By header should be stripped");
  });

  await check("GET /api/health?deep=1 verifies live Supabase PostgreSQL connectivity", async () => {
    const res = await fetch(`${baseUrl}/api/health?deep=1`);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assert(body.database?.status === "ok", `Expected database ok, got ${JSON.stringify(body.database)}`);
    assert(typeof body.database?.latencyMs === "number", "Missing DB latencyMs");
  });

  // 2. Public Pages render cleanly
  for (const route of ["/", "/turfs", "/privacy", "/terms", "/cancellation-policy", "/login", "/register"]) {
    await check(`GET ${route} returns 200`, async () => {
      const res = await fetch(`${baseUrl}${route}`);
      assert(res.status === 200, `Expected 200 on ${route}, got ${res.status}`);
    });
  }

  // 3. Role-protected portals redirect unauthenticated visitors
  const portalRedirects = [
    ["/account", "/login"],
    ["/account/bookings", "/login"],
    ["/account/payments", "/login"],
    ["/account/notifications", "/login"],
    ["/account/support", "/login"],
    ["/owner", "/owner-login"],
    ["/owner/bookings", "/owner-login"],
    ["/owner/payments", "/owner-login"],
    ["/owner/commissions", "/owner-login"],
    ["/owner/reviews", "/owner-login"],
    ["/owner/disputes", "/owner-login"],
    ["/admin", "/admin-login"],
    ["/admin/analytics", "/admin-login"],
    ["/admin/bookings", "/admin-login"],
    ["/admin/commissions", "/admin-login"],
    ["/admin/trust", "/admin-login"],
  ];

  await check("All 16 role-protected portals enforce 307 redirect to role login", async () => {
    for (const [path, expectedLogin] of portalRedirects) {
      const res = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
      const loc = res.headers.get("location") || "";
      assert(
        res.status === 307 && loc.startsWith(expectedLogin),
        `Expected 307 -> ${expectedLogin} on ${path}, got ${res.status} (${loc})`,
      );
    }
  });

  // 4. Protected API routes enforce 401 UNAUTHORIZED before body/param validation
  const protectedApis = [
    ["GET", "/api/bookings"],
    ["POST", "/api/bookings"],
    ["POST", "/api/bookings/respond"],
    ["POST", "/api/bookings/cancel"],
    ["POST", "/api/payments/submit"],
    ["POST", "/api/payments/verify"],
    ["GET", "/api/payments/evidence?paymentId=not-a-uuid"],
    ["POST", "/api/owner/commissions/settlement"],
    ["POST", "/api/admin/commissions/statements"],
    ["GET", "/api/admin/commissions/export?type=ledger"],
    ["GET", "/api/admin/analytics?preset=today&basis=created_at"],
    ["GET", "/api/admin/analytics/export?section=turfs"],
    ["PATCH", "/api/admin/settings"],
    ["POST", "/api/reviews"],
    ["POST", "/api/admin/reviews/moderate"],
    ["POST", "/api/refunds"],
    ["POST", "/api/disputes"],
    ["POST", "/api/schedules/expire-bookings"],
    ["POST", "/api/schedules/booking-reminders"],
  ];

  await check("All 19 protected API & schedule endpoints reject unauthenticated callers with 401", async () => {
    for (const [method, path] of protectedApis) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: method === "GET" ? {} : { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : "{}",
      });
      assert(res.status === 401, `Expected 401 on ${method} ${path}, got ${res.status}`);
    }
  });

  // 5. Malformed JSON returns 400 (never 500)
  await check("Malformed JSON on /api/auth/login returns 400 VALIDATION_ERROR", async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "198.51.100.10",
      },
      body: "{bad-json",
    });
    assert(res.status === 400, `Expected 400, got ${res.status}`);
    const body = await res.json();
    assert(body.error?.code === "VALIDATION_ERROR", `Unexpected code: ${body.error?.code}`);
  });

  // 6. SQLi / PostgREST filter injection payload safely handled (never 500)
  await check("SQLi / PostgREST delimiter injection on /api/turfs does not crash or leak", async () => {
    const payloads = [
      "a,id.neq.00000000-0000-0000-0000-000000000000",
      "'; DROP TABLE bookings; --",
      "<script>alert(1)</script>",
    ];
    for (const p of payloads) {
      const res = await fetch(`${baseUrl}/api/turfs?q=${encodeURIComponent(p)}`);
      assert(res.status < 500, `Server 5xx on payload ${p}: ${res.status}`);
    }
  });

  // 7. Rate limiter enforcement on /api/auth/login (limit = 10/min per IP)
  await check("Rate limiter enforces HTTP 429 + Retry-After on /api/auth/login burst", async () => {
    let saw429 = false;
    let retryAfter = null;
    for (let i = 0; i < 12; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.77",
        },
        body: JSON.stringify({ email: "invalid-email", password: "short" }),
      });
      if (res.status === 429) {
        saw429 = true;
        retryAfter = res.headers.get("retry-after");
        const body = await res.json();
        assert(body.error?.code === "RATE_LIMITED", "Expected RATE_LIMITED error code");
        break;
      }
    }
    assert(saw429, "Expected 429 after exceeding login rate limit");
    assert(Number(retryAfter) >= 1, `Expected valid Retry-After header, got ${retryAfter}`);
  });

  return results;
}

async function runLoadBenchmark() {
  // Simulate 1,000-user browsing load: 100 concurrent virtual users x 10 requests = 1,000 requests
  const concurrency = 100;
  const requestsPerUser = 10;
  const endpoints = [
    "/",
    "/turfs",
    "/api/health",
    "/privacy",
    "/terms",
    "/cancellation-policy",
    "/login",
    "/register",
    "/api/health",
    "/turfs",
  ];

  const latencies = [];
  let okCount = 0;
  let error5xxCount = 0;
  let otherErrorCount = 0;

  const benchStart = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async (_, userIdx) => {
      for (let i = 0; i < requestsPerUser; i++) {
        const path = endpoints[(userIdx + i) % endpoints.length];
        const reqStart = performance.now();
        try {
          const res = await fetch(`${baseUrl}${path}`);
          await res.arrayBuffer();
          const elapsed = performance.now() - reqStart;
          latencies.push(elapsed);
          if (res.status >= 200 && res.status < 400) {
            okCount += 1;
          } else if (res.status >= 500) {
            error5xxCount += 1;
          } else {
            otherErrorCount += 1;
          }
        } catch {
          otherErrorCount += 1;
        }
      }
    }),
  );

  const totalDurationMs = performance.now() - benchStart;
  latencies.sort((a, b) => a - b);

  const totalRequests = concurrency * requestsPerUser;
  const rps = Math.round((totalRequests / (totalDurationMs / 1000)) * 10) / 10;

  return {
    totalRequests,
    concurrency,
    okCount,
    error5xxCount,
    otherErrorCount,
    totalDurationMs: Math.round(totalDurationMs),
    rps,
    p50Ms: Math.round(percentile(latencies, 50)),
    p95Ms: Math.round(percentile(latencies, 95)),
    p99Ms: Math.round(percentile(latencies, 99)),
    maxMs: Math.round(latencies[latencies.length - 1] ?? 0),
  };
}

async function main() {
  const securityResults = await runSecurityAndFunctionalChecks();
  const loadMetrics = await runLoadBenchmark();

  assert(
    loadMetrics.error5xxCount === 0 && loadMetrics.otherErrorCount === 0,
    `Load test had errors: 5xx=${loadMetrics.error5xxCount}, other=${loadMetrics.otherErrorCount}`,
  );

  console.log(
    JSON.stringify(
      {
        status: "ALL_PHASE11_CHECKS_PASSED",
        securityChecksPassed: securityResults.length,
        securityResults,
        loadMetrics,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
