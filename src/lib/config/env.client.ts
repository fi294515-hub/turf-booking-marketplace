import { z } from "zod";

const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default("TurfBD Marketplace"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

function parseOptional(value: string | undefined): string | undefined {
  if (!value || value.trim() === "") {
    return undefined;
  }
  return value.trim();
}

export function getClientEnv(): ClientEnv {
  return clientEnvSchema.parse({
    NEXT_PUBLIC_APP_URL:
      parseOptional(process.env.NEXT_PUBLIC_APP_URL) ?? "http://localhost:3000",
    NEXT_PUBLIC_APP_NAME:
      parseOptional(process.env.NEXT_PUBLIC_APP_NAME) ?? "TurfBD Marketplace",
    NEXT_PUBLIC_SUPABASE_URL: parseOptional(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: parseOptional(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: parseOptional(
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    ),
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: parseOptional(
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    ),
  });
}

export function getSupabasePublicKey(): string | undefined {
  const env = getClientEnv();
  return (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function isSupabaseClientConfigured(): boolean {
  const env = getClientEnv();
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && getSupabasePublicKey());
}
