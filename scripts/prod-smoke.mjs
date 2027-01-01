/**
 * Phase 12 — Production Smoke & Security Verification Script
 * Usage: node scripts/prod-smoke.mjs https://turf-booking-marketplace.vercel.app
 */

const base = process.argv[2] || "https://turf-booking-marketplace.vercel.app";

async function run() {
  const checks = [];
  const check = async (name, fn) => {
    const start = Date.now();
    const info = await fn();
    checks.push({ name, pass: true, ms: Date.now() - start, info });
  };

  await check("GET /api/health + headers", async () => {
    const r = await fetch(`${base}/api/health`);
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    const b = await r.json();
    const headers = {
      nosniff: r.headers.get("x-content-type-options"),
      xfo: r.headers.get("x-frame-options"),
      csp: (r.headers.get("content-security-policy") || "").includes(
        "frame-ancestors",
      ),
      hsts: (r.headers.get("strict-transport-security") || "").includes(
        "max-age",
      ),
    };
    return { phase: b.phase, integrations: b.integrations, headers };
  });

  await check("GET /api/health?deep=1 (sin1 -> Supabase ap-southeast-1)", async () => {
    const r = await fetch(`${base}/api/health?deep=1`);
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    const body = await r.json();
    if (!body.ready || body.serviceRoleDatabase?.status !== "ok") {
      throw new Error(`Health deep check not ready: ${JSON.stringify(body)}`);
    }
    return {
      ready: body.ready,
      database: body.database,
      serviceRoleDatabase: body.serviceRoleDatabase,
    };
  });

  await check("GET /api/ready (deployment readiness probe)", async () => {
    const r = await fetch(`${base}/api/ready`);
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    const body = await r.json();
    if (
      !body.ready ||
      body.checks?.environment?.status !== "ok" ||
      body.checks?.publicDatabase?.status !== "ok" ||
      body.checks?.serviceRoleDatabase?.status !== "ok"
    ) {
      throw new Error(`Readiness probe failed: ${JSON.stringify(body)}`);
    }
    return body.checks;
  });

  for (const path of [
    "/",
    "/turfs",
    "/privacy",
    "/terms",
    "/cancellation-policy",
    "/login",
    "/register",
  ]) {
    await check(`GET ${path}`, async () => {
      const r = await fetch(`${base}${path}`);
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
      return r.status;
    });
  }

  for (const [path, expected] of [
    ["/account", "/login"],
    ["/owner", "/owner-login"],
    ["/admin", "/admin-login"],
    ["/admin/analytics", "/admin-login"],
    ["/admin/commissions", "/admin-login"],
    ["/admin/trust", "/admin-login"],
  ]) {
    await check(`REDIRECT ${path}`, async () => {
      const r = await fetch(`${base}${path}`, { redirect: "manual" });
      const loc = r.headers.get("location") || "";
      if (r.status !== 307 || !loc.startsWith(expected)) {
        throw new Error(`Expected 307 -> ${expected}, got ${r.status} (${loc})`);
      }
      return `${r.status} -> ${loc}`;
    });
  }

  for (const [method, path] of [
    ["POST", "/api/bookings"],
    ["POST", "/api/payments/submit"],
    ["GET", "/api/admin/analytics"],
    ["GET", "/api/admin/commissions/export"],
    ["POST", "/api/schedules/expire-bookings"],
    ["POST", "/api/schedules/booking-reminders"],
  ]) {
    await check(`AUTH ${method} ${path}`, async () => {
      const r = await fetch(`${base}${path}`, {
        method,
        headers: method === "GET" ? {} : { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : "{}",
      });
      if (r.status !== 401) throw new Error(`Expected 401, got ${r.status}`);
      return 401;
    });
  }

  await check("SQLi / PostgREST filter safety on /api/turfs", async () => {
    const r = await fetch(
      `${base}/api/turfs?q=${encodeURIComponent("'; DROP TABLE bookings; --")}`,
    );
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    return 200;
  });

  console.log(
    JSON.stringify(
      {
        status: "PRODUCTION_SMOKE_ALL_PASSED",
        target: base,
        checksPassed: checks.length,
        checks,
      },
      null,
      2,
    ),
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
