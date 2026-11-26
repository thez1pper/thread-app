// Development-only identity provider: issues tokens for a fixed owner or a non-owner guest so the
// preview can demonstrate both outcomes without Clerk. Mounted only for AUTH_MODE=test-jwks outside
// production (see app.ts); loadConfig() refuses that mode in production altogether.
import { Hono } from "hono";
import { z } from "zod";
import type { TestTokenIssuer } from "../auth/verify.js";
import { parseJson } from "../lib/http.js";

const DevTokenRequest = z.object({ user: z.enum(["owner", "guest"]) });

export const DEV_GUEST_CLERK_USER_ID = "user_dev_guest";

export function devRoutes(issuer: TestTokenIssuer, devOwnerClerkUserId: string) {
  const r = new Hono();
  r.post("/token", async (c) => {
    const { user } = await parseJson(c, DevTokenRequest);
    const sub = user === "owner" ? devOwnerClerkUserId : DEV_GUEST_CLERK_USER_ID;
    const expiresInSeconds = 15 * 60;
    const token = await issuer.issue({ sub, expiresInSeconds });
    return c.json({ token, expiresAt: new Date(Date.now() + expiresInSeconds * 1000).toISOString(), user });
  });
  return r;
}
