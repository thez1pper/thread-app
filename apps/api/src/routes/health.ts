import { Hono } from "hono";

export function healthRoutes() {
  const r = new Hono();
  r.get("/", (c) => c.json({ ok: true }));
  return r;
}
