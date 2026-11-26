import { resolveOwnerId, type RawSql } from "@thread/db";
import { createMiddleware } from "hono/factory";
import { ApiHttpError } from "../lib/errors.js";
import { AuthError, type TokenVerifier, type VerifiedIdentity } from "./verify.js";

export interface AuthVariables {
  requestId: string;
  identity: VerifiedIdentity;
  ownerId: string;
  /** Why authentication failed (for the request log; never contains token material). */
  authReason?: string;
}

export type AppEnv = { Variables: AuthVariables };

const BEARER = /^Bearer\s+(\S+)$/i;
/** Fallback carrier for the same token: some preview/reverse proxies rewrite or drop `Authorization`. */
export const ALT_TOKEN_HEADER = "x-auth-token";

/**
 * Requires a valid token – from `Authorization: Bearer …`, or from X-Auth-Token when the bearer header is
 * absent or does not verify. Both carry the identical token and go through the identical verification.
 */
export function authenticate(verifier: TokenVerifier) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const bearer = BEARER.exec(c.req.header("authorization") ?? "")?.[1];
    const alt = c.req.header(ALT_TOKEN_HEADER)?.trim() || undefined;
    const candidates = [bearer, alt].filter((t): t is string => Boolean(t));
    if (candidates.length === 0) {
      c.set("authReason", "missing_token");
      throw new ApiHttpError(401, "unauthorized", "Missing bearer token");
    }
    let lastReason = "invalid_token";
    for (const token of candidates) {
      try {
        c.set("identity", await verifier.verify(token));
        return next();
      } catch (e) {
        if (!(e instanceof AuthError)) throw e;
        lastReason = e.reason;
      }
    }
    c.set("authReason", lastReason);
    throw new ApiHttpError(401, "unauthorized", "Invalid or expired token");
  });
}

export interface OwnerResolver {
  resolve(clerkUserId: string): Promise<string | null>;
  invalidate(): void;
}

/** Looks up the owner allowlist with a short positive/negative cache. */
export function createOwnerResolver(raw: RawSql, ttlMs = 60_000): OwnerResolver {
  const cache = new Map<string, { id: string | null; at: number }>();
  return {
    async resolve(clerkUserId) {
      const hit = cache.get(clerkUserId);
      if (hit && Date.now() - hit.at < ttlMs) return hit.id;
      const id = await resolveOwnerId(raw, clerkUserId);
      cache.set(clerkUserId, { id, at: Date.now() });
      return id;
    },
    invalidate() {
      cache.clear();
    },
  };
}

/** A valid identity that is not on the owner allowlist gets 403 before touching any data. */
export function ownerGate(resolver: OwnerResolver) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ownerId = await resolver.resolve(c.get("identity").clerkUserId);
    if (!ownerId) throw new ApiHttpError(403, "not_an_owner", "This account is not the owner of this workspace");
    c.set("ownerId", ownerId);
    await next();
  });
}
