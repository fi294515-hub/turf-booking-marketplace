import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getServerEnv } from "@/lib/config/env.server";
import { ConfigurationError } from "@/lib/errors";
import type { Database } from "@/types/database";

/**
 * Privileged service-role Supabase client (bypasses RLS).
 * MUST ONLY be used inside verified server-side services (booking transactions,
 * scheduled expiration jobs, and strictly authorized admin operations).
 * Never import in client components or expose to the browser.
 */
export function createSupabaseAdminClient() {
  const env = getServerEnv();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new ConfigurationError(
      "Supabase admin client is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  return createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
