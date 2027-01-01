/**
 * Automated Direct Supabase REST, RPC & Private Storage Allow/Deny Security Suite
 *
 * Tests direct Supabase PostgREST (/rest/v1/*), RPC (/rest/v1/rpc/*), and Storage
 * (/storage/v1/*) access WITHOUT going through Next.js API routes.
 *
 * Usage:
 *   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... node scripts/verify-rls-and-grants.mjs
 */

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !anonKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in environment.",
  );
  process.exit(1);
}

const headers = {
  apikey: anonKey,
  Authorization: `Bearer ${anonKey}`,
  "Content-Type": "application/json",
};

const results = [];
let failed = 0;

async function test(name, fn) {
  try {
    const info = await fn();
    results.push({ name, pass: true, info });
  } catch (err) {
    failed += 1;
    results.push({
      name,
      pass: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function run() {
  // 1. ALLOW: anon can SELECT public marketplace discovery tables
  const publicSelectTables = [
    "turfs",
    "turf_images",
    "turf_facilities",
    "turf_operating_hours",
    "turf_slots",
    "turf_busy_slots",
    "reviews",
    "announcements",
    "promotions",
  ];

  for (const tbl of publicSelectTables) {
    await test(`ALLOW anon SELECT /rest/v1/${tbl}`, async () => {
      const res = await fetch(`${supabaseUrl}/rest/v1/${tbl}?select=*&limit=1`, {
        headers,
      });
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}: ${await res.text()}`);
      }
      return 200;
    });
  }

  // 2. DENY: anon CANNOT SELECT any private, financial, booking, or governance table
  const privateDenyTables = [
    "users",
    "customer_profiles",
    "owner_profiles",
    "bookings",
    "booking_status_history",
    "customer_payments",
    "payment_verification_history",
    "payment_evidence_access_logs",
    "commission_ledger",
    "commission_statements",
    "commission_payments",
    "cancellation_requests",
    "refund_requests",
    "favorites",
    "notifications",
    "disputes",
    "review_reports",
    "turf_approval_history",
    "audit_logs",
    "admin_approval_requests",
    "platform_settings",
    "blocked_periods",
    "owner_verification_documents",
    "collusion_signals",
    "dr_verification_logs",
  ];

  for (const tbl of privateDenyTables) {
    await test(`DENY anon SELECT /rest/v1/${tbl}`, async () => {
      const res = await fetch(`${supabaseUrl}/rest/v1/${tbl}?select=*&limit=1`, {
        headers,
      });
      if (res.status !== 401 && res.status !== 403) {
        throw new Error(`Expected 401/403, got ${res.status}: ${await res.text()}`);
      }
      return res.status;
    });
  }

  // 3. DENY: anon CANNOT INSERT into public discovery or private tables
  for (const tbl of ["turfs", "reviews", "bookings", "commission_ledger", "audit_logs"]) {
    await test(`DENY anon INSERT /rest/v1/${tbl}`, async () => {
      const res = await fetch(`${supabaseUrl}/rest/v1/${tbl}`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      });
      if (res.status !== 401 && res.status !== 403) {
        throw new Error(`Expected 401/403, got ${res.status}: ${await res.text()}`);
      }
      return res.status;
    });
  }

  // 4. DENY: anon CANNOT execute ANY public.engine_* SECURITY DEFINER RPC directly
  const criticalRpcs = [
    "engine_create_booking_request",
    "engine_owner_respond_booking",
    "engine_submit_customer_payment",
    "engine_owner_verify_payment",
    "engine_expire_overdue_bookings",
    "engine_admin_analytics_summary",
    "engine_commission_dashboard_summary",
    "engine_create_admin_approval_request",
    "engine_decide_admin_approval_request",
    "engine_admin_recover_late_payment",
    "engine_admin_reconcile_payment",
    "engine_record_commission_adjustment",
    "engine_admin_reverse_commission_payment",
    "engine_admin_owner_integrity_report",
    "engine_check_rate_limit",
  ];

  for (const rpc of criticalRpcs) {
    await test(`DENY anon RPC /rest/v1/rpc/${rpc}`, async () => {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpc}`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      });
      if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
        throw new Error(`Expected 401/403/404, got ${res.status}: ${await res.text()}`);
      }
      return res.status;
    });
  }

  // 5. DENY: private storage buckets MUST NOT be publicly accessible
  for (const bucket of [
    "payment-evidence",
    "owner-verification-docs",
    "financial-archives",
  ]) {
    await test(`DENY public storage access to ${bucket} bucket`, async () => {
      const res = await fetch(
        `${supabaseUrl}/storage/v1/object/public/${bucket}/test.jpg`,
      );
      if (res.status === 200) {
        throw new Error(`${bucket} bucket returned 200 on public storage URL!`);
      }
      return res.status;
    });
  }

  // 6. DENY: anon direct upload to private storage buckets
  for (const bucket of [
    "payment-evidence",
    "owner-verification-docs",
    "financial-archives",
  ]) {
    await test(`DENY anon upload to ${bucket} bucket`, async () => {
      const res = await fetch(
        `${supabaseUrl}/storage/v1/object/${bucket}/00000000-0000-0000-0000-000000000000/test.jpg`,
        {
          method: "POST",
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            "Content-Type": "image/jpeg",
          },
          body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
        },
      );
      if (res.status !== 400 && res.status !== 401 && res.status !== 403) {
        throw new Error(`Expected 400/401/403, got ${res.status}`);
      }
      return res.status;
    });
  }

  console.log(
    JSON.stringify(
      {
        status: failed === 0 ? "ALL_REST_AND_STORAGE_TESTS_PASSED" : "FAILED",
        total: results.length,
        passed: results.length - failed,
        failed,
        failures: results.filter((r) => !r.pass),
      },
      null,
      2,
    ),
  );

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
