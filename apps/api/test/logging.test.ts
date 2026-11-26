import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, NOTE_ID_1, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
const SECRET = "TOP SECRET NOTE BODY 4711";

beforeAll(async () => {
  t = await createTestContext({ role: "app" });
  token = await t.tokenFor("user_a");
  await t.json("POST", "/api/notes", { token, body: { id: NOTE_ID_1, body: SECRET } });
  await t.json("PUT", `/api/notes/${NOTE_ID_1}`, { token, body: { body: SECRET + " v2" }, headers: { "if-match": "1" } });
  await t.json("GET", `/api/notes/${NOTE_ID_1}?since=${encodeURIComponent(new Date(0).toISOString())}&q=${encodeURIComponent(SECRET)}`, { token });
  await t.call("GET", "/api/notes/not-a-uuid", { token });
  await t.call("GET", "/api/me");
  await t.call("GET", "/api/me", { token: "garbage" });
});
afterAll(async () => {
  await t.close();
});

describe("application logs", () => {
  it("contain no note text, tokens, email addresses, raw ids or query strings", async () => {
    const all = t.logs.join("\n");
    expect(all.length).toBeGreaterThan(0);
    expect(all).not.toContain(SECRET);
    expect(all).not.toContain("Bearer");
    expect(all).not.toContain(token);
    expect(all).not.toContain("a@example.com");
    expect(all).not.toContain(t.ownerA);
    expect(all).not.toContain(NOTE_ID_1);
    expect(all).not.toContain("q=");
  });

  it("log one structured line per request with route template, status and request id", async () => {
    const lines = t.logs.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l.msg === "request");
    expect(lines.length).toBeGreaterThanOrEqual(6);
    for (const line of lines) {
      expect(typeof line.requestId).toBe("string");
      expect(typeof line.status).toBe("number");
      expect(typeof line.route).toBe("string");
      expect(line.route as string).not.toContain(NOTE_ID_1);
    }
    expect(lines.some((l) => l.route === "/api/notes/:id")).toBe(true);
    expect(lines.some((l) => l.status === 401 && l.authReason === "missing_token")).toBe(true);
    expect(lines.some((l) => l.status === 401 && typeof l.authReason === "string" && l.authReason !== "missing_token")).toBe(true);
  });
});
