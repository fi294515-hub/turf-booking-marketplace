import { connection, NextResponse } from "next/server";

import { APP_NAME, BUSINESS_TIMEZONE } from "@/lib/config/constants";
import {
  getRequiredServerEnvDiagnostics,
  getServerEnv,
  getServerIntegrationStatus,
} from "@/lib/config/env.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Deployment readiness check (`GET /api/ready`).
 * Fails closed with HTTP 503 unless:
 * 1. All required server environment variables (including SUPABASE_SERVICE_ROLE_KEY) are set and valid.
 * 2. The public Supabase client can reach Postgres.
 * 3. The privileged service-role client can authenticate and query Postgres.
 * Never returns or exposes secret values.
 */
export async function GET() {
  await connection();

  const diagnostics = getRequiredServerEnvDiagnostics();
  if (!diagnostics.ready) {
    return NextResponse.json(
      {
        ready: false,
        status: "not_ready",
        service: APP_NAME,
        timezone: BUSINESS_TIMEZONE,
        timestampUtc: new Date().toISOString(),
        checks: {
          environment: {
            status: "failed",
            missingRequired: diagnostics.missingRequired,
            misconfigurations: diagnostics.misconfigurations,
          },
          publicDatabase: { status: "skipped" },
          serviceRoleDatabase: { status: "unconfigured" },
        },
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const publicStart = Date.now();
  let publicDatabase: { status: "ok" | "failed"; latencyMs: number };
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("turfs")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "approved")
      .eq("is_active", true);
    publicDatabase = {
      status: error ? "failed" : "ok",
      latencyMs: Date.now() - publicStart,
    };
  } catch {
    publicDatabase = {
      status: "failed",
      latencyMs: Date.now() - publicStart,
    };
  }

  const adminStart = Date.now();
  let serviceRoleDatabase: { status: "ok" | "failed"; latencyMs: number };
  try {
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient
      .from("platform_settings")
      .select("key", { count: "exact", head: true });
    serviceRoleDatabase = {
      status: error ? "failed" : "ok",
      latencyMs: Date.now() - adminStart,
    };
  } catch {
    serviceRoleDatabase = {
      status: "failed",
      latencyMs: Date.now() - adminStart,
    };
  }

  const integrationStatus = getServerIntegrationStatus();
  const env = getServerEnv();
  let rateLimitRedis: { status: "ok" | "failed" | "not_configured"; latencyMs?: number } =
    { status: "not_configured" };

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const redisStart = Date.now();
    try {
      const res = await fetch(
        `${env.UPSTASH_REDIS_REST_URL.replace(/\/$/, "")}/ping`,
        {
          headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}` },
          cache: "no-store",
        },
      );
      rateLimitRedis = {
        status: res.ok ? "ok" : "failed",
        latencyMs: Date.now() - redisStart,
      };
    } catch {
      rateLimitRedis = {
        status: "failed",
        latencyMs: Date.now() - redisStart,
      };
    }
  }

  const ready =
    publicDatabase.status === "ok" && serviceRoleDatabase.status === "ok";

  return NextResponse.json(
    {
      ready,
      status: ready ? "ready" : "not_ready",
      service: APP_NAME,
      timezone: BUSINESS_TIMEZONE,
      timestampUtc: new Date().toISOString(),
      checks: {
        environment: {
          status: "ok",
          warnings: diagnostics.warnings,
        },
        publicDatabase,
        serviceRoleDatabase,
        rateLimit: {
          backend: integrationStatus.rateLimitStore,
          redis: rateLimitRedis,
        },
      },
    },
    {
      status: ready ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
