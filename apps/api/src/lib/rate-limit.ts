import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "./errors.js";

export interface RateLimitOptions {
  capacity: number;
  refillPerSecond: number;
  keyFn: (c: Context<AppEnv>) => string | undefined;
  now?: () => number;
}

/** In-memory token bucket per key. Sufficient for a single-owner deployment; replace with a shared store if the API is ever scaled out. */
export function rateLimit(opts: RateLimitOptions) {
  const buckets = new Map<string, { tokens: number; updated: number }>();
  const now = opts.now ?? Date.now;

  const prune = (t: number) => {
    if (buckets.size < 10_000) return;
    for (const [k, b] of buckets) if (t - b.updated > 600_000) buckets.delete(k);
  };

  return createMiddleware<AppEnv>(async (c, next) => {
    const key = opts.keyFn(c);
    if (!key) return next();
    const t = now();
    prune(t);
    const b = buckets.get(key) ?? { tokens: opts.capacity, updated: t };
    b.tokens = Math.min(opts.capacity, b.tokens + ((t - b.updated) / 1000) * opts.refillPerSecond);
    b.updated = t;
    if (b.tokens < 1) {
      buckets.set(key, b);
      throw new ApiHttpError(429, "rate_limited", "Too many requests");
    }
    b.tokens -= 1;
    buckets.set(key, b);
    await next();
  });
}

export function clientIp(c: Context<AppEnv>): string {
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return c.req.header("x-real-ip") ?? "unknown";
}
