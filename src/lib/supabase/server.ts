import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

import {
  getServerEnv,
  getServerSupabasePublicKey,
} from "@/lib/config/env.server";
import { ConfigurationError } from "@/lib/errors";
import type { Database } from "@/types/database";

/**
 * Cookie-backed Supabase client for Server Components, Route Handlers,
 * and Server Actions. Enforces PostgreSQL RLS under the caller's session.
 *
 * Calls `await connection()` before constructing the client so Next.js 16
 * Cache Components / PPR always renders session-dependent trees at request
 * time instead of hitting `Date.now()` inside `@supabase/auth-js` during
 * static prerendering.
 */
export async function createSupabaseServerClient() {
  await connection();

  const env = getServerEnv();
  const publicKey = getServerSupabasePublicKey();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !publicKey) {
    throw new ConfigurationError(
      "Supabase server client is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, publicKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component render where cookies are read-only;
          // session cookie refresh is handled in src/proxy.ts.
        }
      },
    },
  });
}
