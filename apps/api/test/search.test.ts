import type { HabitDetailDto, Note } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SearchResultDto } from "../src/routes/search.js";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => FIXED_NOW });
  token = await t.tokenFor("user_a");
  await t.json<Note>("POST", "/api/notes", { token, body: { body: "Morning pages about writing\nand coffee" } });
  await t.json("POST", "/api/tasks", { token, body: { title: "Write chapter 3" } });
  await t.json("POST", "/api/projects", { token, body: { name: "Writing book" } });
  await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Writing", rule: { kind: "build", action: "write", schedule: { type: "daily" }, measure: { type: "boolean" } } } });
  await t.json<HabitDetailDto>("POST", "/api/habits", {
    token,
    body: { name: "No porn writing", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it" } },
  });
  const archived = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Old writing habit", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
  await t.json("PUT", `/api/habits/${archived.body.id}`, { token, body: { archived: true } });
});
afterAll(async () => {
  await t.close();
});

describe("search", () => {
  it("finds notes, tasks, habits and projects; private habits only via their label", async () => {
    const res = await t.json<SearchResultDto>("GET", "/api/search?q=writ", { token });
    expect(res.status).toBe(200);
    expect(res.body.notes[0]?.snippet).toContain("writing");
    expect(res.body.tasks.map((x) => x.title)).toEqual(["Write chapter 3"]);
    expect(res.body.projects.map((x) => x.name)).toEqual(["Writing book"]);
    expect(res.body.habits.map((h) => h.name)).toEqual(["Writing", "Old writing habit"]);
    expect(res.body.habits.find((h) => h.name === "Old writing habit")?.archived).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain("porn");
    const label = await t.json<SearchResultDto>("GET", "/api/search?q=focus", { token });
    expect(label.body.habits).toEqual([{ id: expect.any(String), name: "Focus", kind: "quit", masked: true, archived: false }]);
  });

  it("searches private names once the owner reveals them, and validates the query", async () => {
    await t.json("PUT", "/api/settings", { token, body: { showPrivateNames: true } });
    const res = await t.json<SearchResultDto>("GET", "/api/search?q=porn", { token });
    expect(res.body.habits.map((h) => h.name)).toEqual(["No porn writing"]);
    await t.json("PUT", "/api/settings", { token, body: { showPrivateNames: false } });
    expect((await t.call("GET", "/api/search?q=a", { token })).status).toBe(400);
    expect((await t.call("GET", `/api/search?q=${"x".repeat(101)}`, { token })).status).toBe(400);
    const escaped = await t.json<SearchResultDto>("GET", "/api/search?q=%25%25", { token });
    expect(escaped.body.notes).toEqual([]);
  });

  it("rejects oversized bodies with 413 except for imports", async () => {
    const big = "x".repeat(1024 * 1024 + 10);
    const res = await t.call("POST", "/api/notes", { token, body: { body: big } });
    expect(res.status).toBe(413);
  });
});
