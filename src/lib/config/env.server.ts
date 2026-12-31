import "server-only";

import { z } from "zod";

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
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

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
  });
}

export function getServerSupabasePublicKey(): string | undefined {
  const env = getServerEnv();
  return (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getServerIntegrationStatus() {
  const env = getServerEnv();
  const publicKey = getServerSupabasePublicKey();
  return {
    supabasePublic: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && publicKey),
    supabaseAdmin: Boolean(
      env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY,
    ),
    emailProvider: env.EMAIL_PROVIDER,
    smsProvider: env.SMS_PROVIDER,
    schedulesSecured: Boolean(env.SCHEDULE_SECRET || env.CRON_SECRET),
  } as const;
}
