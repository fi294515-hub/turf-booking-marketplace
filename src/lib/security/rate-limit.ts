import "server-only";

import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

import { getServerEnv } from "@/lib/config/env.server";
import { ConfigurationError, RateLimitError } from "@/lib/errors";
import {
  assertSupabaseAdminConfigured,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";

interface RateLimitBucket {
  timestamps: number[];
  windowMs: number;
}

const MAX_TRACKED_KEYS = 10_000;
const globalBuckets = new Map<string, RateLimitBucket>();

function extractClientKey(request: NextRequest): string {
  // Prefer authoritative platform edge IP headers before generic X-Forwarded-For
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp =
    request.headers.get("x-real-ip") ??
    request.headers.get("cf-connecting-ip");
  if (realIp && realIp.trim().length > 0) {
    return realIp.trim();
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "local";
}

function hashIdentifier(value: string): string {
  return createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
}

function pruneBuckets(now: number) {
  if (globalBuckets.size < MAX_TRACKED_KEYS) return;
  for (const [k, bucket] of globalBuckets.entries()) {
    const cutoff = now - bucket.windowMs;
    const recent = bucket.timestamps.filter((t) => t > cutoff);
    if (recent.length === 0) {
      globalBuckets.delete(k);
    } else {
      bucket.timestamps = recent;
    }
  }
}

export interface RateLimitPolicy {
  /** Namespace for the endpoint (e.g. 'auth:login') */
  namespace: string;
  /** Maximum requests allowed within windowMs */
  limit: number;
  /** Sliding/window length in milliseconds */
  windowMs: number;
  /**
   * Optional account/user identifier (e.g. authenticated userId or email).
   * Hashed before storage so PII is never persisted in rate-limit counters.
   */
  subjectKey?: string;
  /**
   * Controls bucket keying:
   * - 'ip': keyed by client IP only
   * - 'subject': keyed by subjectKey only (prevents mobile CGNAT lockouts across users)
   * - 'ip+subject': keyed by both client IP and subjectKey
   */
  scope?: "ip" | "subject" | "ip+subject";
}

function buildBucketKey(request: NextRequest, policy: RateLimitPolicy): string {
  const scope = policy.scope ?? (policy.subjectKey ? "subject" : "ip");
  const clientIp = extractClientKey(request);

  if (scope === "subject" && policy.subjectKey) {
    return `rl:${policy.namespace}:sub:${hashIdentifier(policy.subjectKey)}`;
  }
  if (scope === "ip+subject" && policy.subjectKey) {
    return `rl:${policy.namespace}:ip:${clientIp}:sub:${hashIdentifier(policy.subjectKey)}`;
  }
  return `rl:${policy.namespace}:ip:${clientIp}`;
}

/**
 * Local development/test fallback limiter (never silently used in production when
 * distributed storage is unconfigured).
 */
export function enforceRateLimit(
  request: NextRequest,
  policy: RateLimitPolicy,
): { remaining: number; limit: number } {
  const now = Date.now();
  pruneBuckets(now);

  const bucketKey = buildBucketKey(request, policy);
  const cutoff = now - policy.windowMs;

  const bucket = globalBuckets.get(bucketKey) ?? {
    timestamps: [],
    windowMs: policy.windowMs,
  };

  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= policy.limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + policy.windowMs - now) / 1000),
    );
    globalBuckets.set(bucketKey, bucket);
    throw new RateLimitError(retryAfterSeconds);
  }

  bucket.timestamps.push(now);
  globalBuckets.set(bucketKey, bucket);

  return {
    remaining: Math.max(0, policy.limit - bucket.timestamps.length),
    limit: policy.limit,
  };
}

/**
 * Optional Upstash Redis REST backend (atomic INCR + PEXPIRE via pipeline).
 * Used automatically when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are configured.
 */
async function checkUpstashRedisLimit(
  bucketKey: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number } | null> {
  const env = getServerEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }

  const windowSlot = Math.floor(Date.now() / 1000 / windowSeconds);
  const redisKey = `${bucketKey}:w${windowSlot}`;

  try {
    const res = await fetch(
      `${env.UPSTASH_REDIS_REST_URL.replace(/\/$/, "")}/pipeline`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["EXPIRE", redisKey, windowSeconds, "NX"],
          ["TTL", redisKey],
        ]),
        cache: "no-store",
      },
    );

    if (!res.ok) return null;
    const results = (await res.json()) as Array<{ result?: number }>;
    const count = Number(results?.[0]?.result ?? 0);
    const ttl = Math.max(1, Number(results?.[2]?.result ?? windowSeconds));

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: ttl,
    };
  } catch {
    return null;
  }
}

/**
 * Distributed shared-store rate limiter across all Vercel serverless instances:
 * 1. Primary: Upstash Redis REST (when UPSTASH_REDIS_REST_URL/TOKEN are set)
 * 2. Shared Postgres fallback: `public.engine_check_rate_limit` (`private.rate_limit_counters`)
 * Fails closed in production if neither distributed backend is configured.
 */
export async function enforceDistributedRateLimit(
  request: NextRequest,
  policy: RateLimitPolicy,
): Promise<{ remaining: number; limit: number }> {
  const bucketKey = buildBucketKey(request, policy);
  const windowSeconds = Math.max(1, Math.ceil(policy.windowMs / 1000));

  // 1. Prefer Upstash Redis REST if configured
  const redisResult = await checkUpstashRedisLimit(
    bucketKey,
    policy.limit,
    windowSeconds,
  );
  if (redisResult) {
    if (!redisResult.allowed) {
      throw new RateLimitError(redisResult.retryAfterSeconds);
    }
    return { remaining: redisResult.remaining, limit: policy.limit };
  }

  // 2. Shared PostgreSQL distributed store (works across all Vercel isolates)
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    if (process.env.NODE_ENV === "production") {
      assertSupabaseAdminConfigured();
    }
    return enforceRateLimit(request, policy);
  }

  try {
    const adminClient = createSupabaseAdminClient();
    const { data, error } = await adminClient.rpc("engine_check_rate_limit", {
      p_bucket_key: bucketKey,
      p_limit: policy.limit,
      p_window_seconds: windowSeconds,
    });

    if (error) {
      return enforceRateLimit(request, policy);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return enforceRateLimit(request, policy);
    }

    if (!row.allowed) {
      throw new RateLimitError(Math.max(1, Number(row.retry_after_seconds ?? 1)));
    }

    return {
      remaining: Math.max(0, Number(row.remaining ?? 0)),
      limit: policy.limit,
    };
  } catch (err) {
    if (err instanceof RateLimitError || err instanceof ConfigurationError) {
      throw err;
    }
    return enforceRateLimit(request, policy);
  }
}
