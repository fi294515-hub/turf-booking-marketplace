import "server-only";

import { createClient } from "@supabase/supabase-js";

import {
  getRequiredServerEnvDiagnostics,
  getServerEnv,
} from "@/lib/config/env.server";
import { ConfigurationError } from "@/lib/errors";
import type { Database } from "@/types/database";

/**
 * Verifies that the privileged Supabase service-role configuration is present
 * and valid. Fails closed with an explicit 503 ConfigurationError.
 */
export function assertSupabaseAdminConfigured(): void {
  const diagnostics = getRequiredServerEnvDiagnostics();
  if (!diagnostics.ready) {
    const reasons = [
      ...(diagnostics.missingRequired.length > 0
        ? [`Missing: ${diagnostics.missingRequired.join(", ")}`]
        : []),
      ...diagnostics.misconfigurations,
    ].join(". ");

    throw new ConfigurationError(
      `Required server database configuration is incomplete (${reasons}). Critical operations are disabled until configured.`,
    );
  }
}

/**
 * Privileged service-role Supabase client (bypasses RLS).
 * MUST ONLY be used inside verified server-side services (booking transactions,
 * scheduled expiration jobs, and strictly authorized admin operations).
 * Never import in client components or expose to the browser.
 * Always fails closed if SUPABASE_SERVICE_ROLE_KEY is missing or invalid.
 */
export function createSupabaseAdminClient() {
  assertSupabaseAdminConfigured();
  const env = getServerEnv();

  return createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL!,
    env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
