import { createHash } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { pino, type DestinationStream, type Logger } from "pino";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "./errors.js";

export type { Logger };

export function createLogger(opts: { level: string; destination?: DestinationStream }): Logger {
  const options = { level: opts.level, base: null, timestamp: pino.stdTimeFunctions.isoTime };
  return opts.destination ? pino(options, opts.destination) : pino(options);
}

/** Owners are referenced in logs only by a short hash, never by id. */
export function ownerHash(ownerId: string | undefined): string | undefined {
  return ownerId ? createHash("sha256").update(ownerId).digest("hex").slice(0, 12) : undefined;
}

/**
 * Logs one line per request with an allowlist of fields: no URLs with ids (the route template is used),
 * no query strings, no headers, no bodies.
 */
export function requestLogger(logger: Logger) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const start = performance.now();
    let status: number | undefined;
    try {
      await next();
      status = c.res.status;
    } catch (err) {
      status = err instanceof ApiHttpError ? err.status : 500;
      throw err;
    } finally {
      logger.info(
        {
          requestId: c.get("requestId"),
          method: c.req.method,
          route: c.req.routePath,
          status,
          durationMs: Math.round(performance.now() - start),
          owner: ownerHash(c.get("ownerId")),
          authReason: c.get("authReason"),
        },
        "request",
      );
    }
  });
}
