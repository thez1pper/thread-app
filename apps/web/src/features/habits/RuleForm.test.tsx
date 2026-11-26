import { describe, expect, it } from "vitest";
import { draftFromRule, draftToRule, emptyDraft } from "./RuleForm";

describe("rule drafts", () => {
  it("builds the spec example from form input", () => {
    const draft = emptyDraft("build");
    if (draft.kind !== "build") throw new Error("unexpected kind");
    const parsed = draftToRule({ ...draft, action: "write", cue: "After coffee", scheduleType: "weekdays", days: [5, 1, 3], measureType: "duration", target: "20", minimum: "5" });
    expect(parsed.rule).toEqual({
      kind: "build",
      action: "write",
      cue: "After coffee",
      schedule: { type: "weekdays", days: [1, 3, 5] },
      measure: { type: "duration", minimum: 5, target: 20 },
    });
  });

  it("reports the first problem instead of producing a rule", () => {
    const draft = emptyDraft("build");
    if (draft.kind !== "build") throw new Error("unexpected kind");
    const parsed = draftToRule({ ...draft, action: "write", measureType: "duration", target: "20", minimum: "30" });
    expect(parsed.rule).toBeNull();
    expect(parsed.error).toMatch(/Minimum cannot exceed the target/);
    expect(draftToRule({ ...draft, action: "" }).error).toMatch(/action/);
  });

  it("round-trips an existing rule through the draft", () => {
    const rule = { kind: "reduce" as const, behavior: "scrolling", limit: { measure: "duration" as const, max: 30 }, period: "day" as const };
    expect(draftToRule(draftFromRule(rule)).rule).toEqual(rule);
    const quit = { kind: "quit" as const, statement: "No porn", breakDefinition: "Opening it on purpose" };
    expect(draftToRule(draftFromRule(quit)).rule).toEqual(quit);
  });
});
