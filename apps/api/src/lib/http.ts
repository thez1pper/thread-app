import { UuidSchema } from "@thread/core";
import type { Context } from "hono";
import type { z } from "zod";
import { ApiHttpError } from "./errors.js";

/** Parse a JSON body against a schema; unknown keys are stripped by the schemas (owner ids can never be injected). */
export async function parseJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiHttpError(400, "validation", "Body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiHttpError(400, "validation", first ? `${first.path.join(".") || "body"}: ${first.message}` : "Invalid body");
  }
  return parsed.data;
}

/** Path ids must be UUIDs; anything else is indistinguishable from a missing record. */
export function uuidParam(c: Context, name: string): string {
  const value = c.req.param(name);
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new ApiHttpError(404, "not_found", "Not found");
  return parsed.data;
}

/** If-Match carries the revision the client last saw, e.g. `If-Match: "3"` or `If-Match: 3`. */
export function ifMatchRevision(c: Context, { required }: { required: boolean }): number | undefined {
  const header = c.req.header("if-match");
  if (header === undefined || header === "") {
    if (required) throw new ApiHttpError(428, "precondition_required", "If-Match header with the current revision is required");
    return undefined;
  }
  const n = Number(header.replace(/^W\//, "").replace(/"/g, ""));
  if (!Number.isInteger(n) || n < 1) throw new ApiHttpError(400, "validation", "If-Match must be a positive integer revision");
  return n;
}

export function etag(revision: number): string {
  return `"${revision}"`;
}
