import { createBrowserClient } from "@supabase/ssr";

import { getClientEnv, getSupabasePublicKey } from "@/lib/config/env.client";
import { ConfigurationError } from "@/lib/errors";
import type { Database } from "@/types/database";

export function createSupabaseBrowserClient() {
  const env = getClientEnv();
  const publicKey = getSupabasePublicKey();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !publicKey) {
    throw new ConfigurationError(
      "Supabase browser client is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, publicKey);
}
