import { connection, NextResponse, type NextRequest } from "next/server";

import { APP_NAME, BUSINESS_TIMEZONE } from "@/lib/config/constants";
import {
  getRequiredServerEnvDiagnostics,
  getServerIntegrationStatus,
} from "@/lib/config/env.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  await connection();
  const diagnostics = getRequiredServerEnvDiagnostics();
  const integrations = getServerIntegrationStatus();
  const deepCheck = request.nextUrl.searchParams.get("deep") === "1";

  let database: { status: "skipped" | "ok" | "degraded"; latencyMs?: number } =
    { status: "skipped" };
  let serviceRoleDatabase: {
    status: "skipped" | "ok" | "degraded" | "unconfigured";
    latencyMs?: number;
  } = integrations.supabaseAdmin
    ? { status: "skipped" }
    : { status: "unconfigured" };

  if (deepCheck && integrations.supabasePublic) {
    const start = Date.now();
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase
        .from("turfs")
        .select("id", { count: "exact", head: true })
        .eq("approval_status", "approved")
        .eq("is_active", true);

      database = {
        status: error ? "degraded" : "ok",
        latencyMs: Date.now() - start,
      };
    } catch {
      database = {
        status: "degraded",
        latencyMs: Date.now() - start,
      };
    }
  }

  if (deepCheck && integrations.supabaseAdmin) {
    const start = Date.now();
    try {
      const adminClient = createSupabaseAdminClient();
      const { error } = await adminClient
        .from("platform_settings")
        .select("key", { count: "exact", head: true });

      serviceRoleDatabase = {
        status: error ? "degraded" : "ok",
        latencyMs: Date.now() - start,
      };
    } catch {
      serviceRoleDatabase = {
        status: "degraded",
        latencyMs: Date.now() - start,
      };
    }
  }

  const ready =
    diagnostics.ready &&
    database.status !== "degraded" &&
    serviceRoleDatabase.status !== "degraded" &&
    serviceRoleDatabase.status !== "unconfigured";

  const status = !diagnostics.ready
    ? "not_ready"
    : database.status === "degraded" ||
        serviceRoleDatabase.status === "degraded"
      ? "degraded"
      : "ok";

  return NextResponse.json(
    {
      status,
      ready,
      service: APP_NAME,
      phase: "phase-12-production-launch",
      timezone: BUSINESS_TIMEZONE,
      timestampUtc: new Date().toISOString(),
      database,
      serviceRoleDatabase,
      integrations: {
        supabasePublicConfigured: integrations.supabasePublic,
        supabaseAdminConfigured: integrations.supabaseAdmin,
        emailProvider: integrations.emailProvider,
        smsProvider: integrations.smsProvider,
        schedulesSecured: integrations.schedulesSecured,
        rateLimitStore: integrations.rateLimitStore,
      },
      ...(diagnostics.ready
        ? {}
        : {
            configurationErrors: {
              missingRequired: diagnostics.missingRequired,
              misconfigurations: diagnostics.misconfigurations,
            },
          }),
    },
    {
      status: ready ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
