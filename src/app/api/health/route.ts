import { connection, NextResponse, type NextRequest } from "next/server";

import { APP_NAME, BUSINESS_TIMEZONE } from "@/lib/config/constants";
import { getServerIntegrationStatus } from "@/lib/config/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  await connection();
  const integrations = getServerIntegrationStatus();
  const deepCheck = request.nextUrl.searchParams.get("deep") === "1";

  let database: { status: "skipped" | "ok" | "degraded"; latencyMs?: number } =
    { status: "skipped" };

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

  return NextResponse.json(
    {
      status: database.status === "degraded" ? "degraded" : "ok",
      service: APP_NAME,
      phase: "phase-12-production-launch",
      timezone: BUSINESS_TIMEZONE,
      timestampUtc: new Date().toISOString(),
      database,
      integrations: {
        supabasePublicConfigured: integrations.supabasePublic,
        supabaseAdminConfigured: integrations.supabaseAdmin,
        emailProvider: integrations.emailProvider,
        smsProvider: integrations.smsProvider,
        schedulesSecured: integrations.schedulesSecured,
      },
    },
    {
      status: database.status === "degraded" ? 503 : 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
