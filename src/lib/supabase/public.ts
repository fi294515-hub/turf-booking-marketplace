import "server-only";

import { createClient } from "@supabase/supabase-js";

import {
  getServerEnv,
  getServerSupabasePublicKey,
} from "@/lib/config/env.server";
import { ConfigurationError } from "@/lib/errors";
import type { Database } from "@/types/database";

let cachedPublicClient: ReturnType<typeof createClient<Database>> | null = null;

/**
 * Strictly anonymous, cookieless Supabase client for public, non-sensitive
 * marketplace catalog reads (approved turfs, facilities, operating hours,
 * published reviews, and privacy-safe `turf_busy_slots`).
 *
 * Safe to invoke inside Next.js 16 `"use cache"` functions because it never
 * accesses request cookies or private user sessions. Postgres RLS + grants
 * restrict this client strictly to `anon`-allowed public tables.
 */
export function createSupabasePublicClient() {
  if (cachedPublicClient) {
    return cachedPublicClient;
  }

  const env = getServerEnv();
  const publicKey = getServerSupabasePublicKey();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !publicKey) {
    throw new ConfigurationError(
      "Supabase public client is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  cachedPublicClient = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    publicKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    },
  );

  return cachedPublicClient;
}
