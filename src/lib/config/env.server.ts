import "server-only";

import { z } from "zod";

import { ConfigurationError } from "@/lib/errors";

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  GOOGLE_MAPS_SERVER_API_KEY: z.string().min(1).optional(),
  EMAIL_PROVIDER: z.enum(["none", "resend", "smtp"]).default("none"),
  EMAIL_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().email().optional(),
  SMS_PROVIDER: z.enum(["none", "sslwireless", "twilio"]).default("none"),
  SMS_API_KEY: z.string().min(1).optional(),
  SMS_SENDER_ID: z.string().min(1).optional(),
  SCHEDULE_SECRET: z.string().min(16).optional(),
  CRON_SECRET: z.string().min(16).optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export interface ServerReadinessDiagnostics {
  ready: boolean;
  missingRequired: string[];
  misconfigurations: string[];
  warnings: string[];
}

function parseOptional(value: string | undefined): string | undefined {
  if (!value || value.trim() === "") {
    return undefined;
  }
  return value.trim();
}

export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV ?? "development",
    NEXT_PUBLIC_APP_URL:
      parseOptional(process.env.NEXT_PUBLIC_APP_URL) ?? "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: parseOptional(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: parseOptional(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: parseOptional(
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    ),
    SUPABASE_SERVICE_ROLE_KEY: parseOptional(
      process.env.SUPABASE_SERVICE_ROLE_KEY,
    ),
    GOOGLE_MAPS_SERVER_API_KEY: parseOptional(
      process.env.GOOGLE_MAPS_SERVER_API_KEY,
    ),
    EMAIL_PROVIDER: parseOptional(process.env.EMAIL_PROVIDER) ?? "none",
    EMAIL_API_KEY: parseOptional(process.env.EMAIL_API_KEY),
    EMAIL_FROM: parseOptional(process.env.EMAIL_FROM),
    SMS_PROVIDER: parseOptional(process.env.SMS_PROVIDER) ?? "none",
    SMS_API_KEY: parseOptional(process.env.SMS_API_KEY),
    SMS_SENDER_ID: parseOptional(process.env.SMS_SENDER_ID),
    SCHEDULE_SECRET: parseOptional(process.env.SCHEDULE_SECRET),
    CRON_SECRET: parseOptional(process.env.CRON_SECRET),
    UPSTASH_REDIS_REST_URL:
      parseOptional(process.env.UPSTASH_REDIS_REST_URL) ??
      parseOptional(process.env.KV_REST_API_URL),
    UPSTASH_REDIS_REST_TOKEN:
      parseOptional(process.env.UPSTASH_REDIS_REST_TOKEN) ??
      parseOptional(process.env.KV_REST_API_TOKEN),
  });
}

export function getServerSupabasePublicKey(): string | undefined {
  const env = getServerEnv();
  return (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Evaluates required server environment variables without ever exposing secret values.
 */
export function getRequiredServerEnvDiagnostics(): ServerReadinessDiagnostics {
  const env = getServerEnv();
  const publicKey = getServerSupabasePublicKey();

  const missingRequired: string[] = [];
  const misconfigurations: string[] = [];
  const warnings: string[] = [];

  if (!env.NEXT_PUBLIC_SUPABASE_URL) {
    missingRequired.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!publicKey) {
    missingRequired.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    missingRequired.push("SUPABASE_SERVICE_ROLE_KEY");
  }

  // Guard against accidental privilege downgrade or secret exposure in NEXT_PUBLIC_* vars
  if (
    env.SUPABASE_SERVICE_ROLE_KEY &&
    publicKey &&
    env.SUPABASE_SERVICE_ROLE_KEY === publicKey
  ) {
    misconfigurations.push(
      "SUPABASE_SERVICE_ROLE_KEY must not match the public/anon Supabase key.",
    );
  }

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("NEXT_PUBLIC_") || !value) continue;
    if (
      key.toUpperCase().includes("SERVICE_ROLE") ||
      value.trim().startsWith("sb_secret_")
    ) {
      misconfigurations.push(
        `Public environment variable ${key} must never hold a service-role or secret key.`,
      );
    }
  }

  if (env.NODE_ENV === "production" && !env.SCHEDULE_SECRET && !env.CRON_SECRET) {
    warnings.push(
      "Neither CRON_SECRET nor SCHEDULE_SECRET is configured; scheduled booking expiration/reminder jobs will reject requests.",
    );
  }

  return {
    ready: missingRequired.length === 0 && misconfigurations.length === 0,
    missingRequired,
    misconfigurations,
    warnings,
  };
}

/**
 * Validates required server environment variables once during server startup.
 * - Skipped during `next build` static phase so CI builds do not need production secrets.
 * - Fails closed in production runtime (and when STRICT_ENV_VALIDATION=true) if any
 *   required variable is missing or misconfigured.
 */
export function assertServerStartupEnv(): void {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }

  const diagnostics = getRequiredServerEnvDiagnostics();

  if (diagnostics.warnings.length > 0) {
    console.warn(
      `[startup-env-warning] ${diagnostics.warnings.join(" ")}`,
    );
  }

  if (!diagnostics.ready) {
    const parts: string[] = [];
    if (diagnostics.missingRequired.length > 0) {
      parts.push(
        `Missing required server environment variables: ${diagnostics.missingRequired.join(", ")}`,
      );
    }
    if (diagnostics.misconfigurations.length > 0) {
      parts.push(
        `Environment misconfigurations: ${diagnostics.misconfigurations.join(" ")}`,
      );
    }
    const message = `${parts.join(". ")}. Critical booking, payment, and admin operations cannot run safely until resolved.`;

    const strict =
      process.env.NODE_ENV === "production" ||
      process.env.STRICT_ENV_VALIDATION === "true";

    if (strict) {
      console.error(`[startup-env-fatal] ${message}`);
      throw new ConfigurationError(message);
    }

    console.error(`[startup-env-error] ${message}`);
  }
}

export function getServerIntegrationStatus() {
  const env = getServerEnv();
  const diagnostics = getRequiredServerEnvDiagnostics();
  const publicKey = getServerSupabasePublicKey();
  return {
    ready: diagnostics.ready,
    supabasePublic: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && publicKey),
    supabaseAdmin:
      Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) &&
      diagnostics.misconfigurations.length === 0,
    emailProvider: env.EMAIL_PROVIDER,
    smsProvider: env.SMS_PROVIDER,
    schedulesSecured: Boolean(env.SCHEDULE_SECRET || env.CRON_SECRET),
    rateLimitStore:
      env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
        ? ("upstash_redis" as const)
        : env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
          ? ("supabase_postgres" as const)
          : ("unconfigured" as const),
    missingRequired: diagnostics.missingRequired,
    misconfigurations: diagnostics.misconfigurations,
  } as const;
}
