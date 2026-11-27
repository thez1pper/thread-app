import type { ApiErrorCode } from "@thread/core";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Logger } from "pino";

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 428 | 429 | 500;

export class ApiHttpError extends Error {
  override name = "ApiHttpError";
  constructor(
    readonly status: ErrorStatus,
    readonly code: ApiErrorCode,
    message?: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
  }
}

function requestIdOf(c: Context): string | undefined {
  const id: unknown = c.get("requestId" as never);
  return typeof id === "string" ? id : undefined;
}

/** Maps errors to JSON responses. Unexpected errors never leak messages or stacks to the client. */
export function errorHandler(logger: Logger) {
  return (err: Error, c: Context): Response => {
    const requestId = requestIdOf(c);
    if (err instanceof ApiHttpError) {
      return c.json({ error: err.code, message: err.message, requestId, ...err.extra }, err.status as ContentfulStatusCode);
    }
    // Hono's HTTPException (e.g. body too large) carries its own status.
    const status = (err as { status?: number }).status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return c.json({ error: "validation", message: status === 413 ? "Request body too large" : err.message, requestId }, status as ContentfulStatusCode);
    }
    logger.error(
      {
        requestId,
        errName: err.name,
        errCode: (err as { code?: string }).code,
        // Driver messages carry no request bodies; truncated to keep log lines bounded.
        errMessage: String(err.message).slice(0, 300),
      },
      "unhandled error",
    );
    return c.json({ error: "internal", requestId }, 500);
  };
}

export function notFoundHandler(c: Context): Response {
  // Same shape as every other error: code, message, request id.
  return c.json({ error: "not_found", message: "Not found", requestId: requestIdOf(c) }, 404);
}
