import "server-only";

import type { NextRequest } from "next/server";

import { RateLimitError } from "@/lib/errors";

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
  /** Sliding window length in milliseconds */
  windowMs: number;
}

/**
 * Enforces a server-side sliding-window rate limit keyed by endpoint + client IP.
 * Throws `RateLimitError` (HTTP 429 + Retry-After) when exceeded.
 */
export function enforceRateLimit(
  request: NextRequest,
  policy: RateLimitPolicy,
): { remaining: number; limit: number } {
  const now = Date.now();
  pruneBuckets(now);

  const clientIp = extractClientKey(request);
  const bucketKey = `${policy.namespace}:${clientIp}`;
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
