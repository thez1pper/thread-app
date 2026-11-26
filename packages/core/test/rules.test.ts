import { describe, expect, it } from "vitest";
import { HabitRuleSchema, type HabitRule } from "../src/rules.js";
import { ruleExample, ruleSentence } from "../src/text.js";

const writing: HabitRule = {
  kind: "build",
  action: "write",
  cue: "After coffee",
  schedule: { type: "weekdays", days: [1, 3, 5] },
  measure: { type: "duration", minimum: 5, target: 20 },
};

describe("rule sentences", () => {
  it("reads the spec example back in one sentence", () => {
    expect(ruleSentence(writing)).toBe("After coffee on Monday, Wednesday, and Friday, write for 20 minutes. 5 minutes is my minimum.");
  });

  it("covers daily, weekly, boolean and quantity builds", () => {
    expect(ruleSentence({ kind: "build", action: "meditate", schedule: { type: "daily" }, measure: { type: "boolean" } })).toBe(
      "Every day, meditate.",
    );
    expect(
      ruleSentence({
        kind: "build",
        action: "read",
        schedule: { type: "weekly", targetDays: 3 },
        measure: { type: "quantity", unit: "pages", minimum: null, target: 20 },
      }),
    ).toBe("On 3 days each week, read 20 pages.");
    expect(
      ruleSentence({ kind: "build", action: "stretch", schedule: { type: "weekdays", days: [6, 0] }, measure: { type: "duration", minimum: null, target: 10 } }),
    ).toBe("On Sunday and Saturday, stretch for 10 minutes.");
  });

  it("formats reduce and quit rules", () => {
    expect(ruleSentence({ kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" })).toBe(
      "No more than 30 minutes of scrolling per day.",
    );
    expect(ruleSentence({ kind: "reduce", behavior: "coffees", limit: { measure: "count", max: 2 }, period: "week" })).toBe(
      "No more than 2 coffees per week.",
    );
    expect(ruleSentence({ kind: "quit", statement: "No porn – on any device, in any form", breakDefinition: "Opening it on purpose, even briefly" })).toBe(
      "No porn – on any device, in any form.",
    );
  });

  it("explains what counts, including the minimum-vs-target example", () => {
    expect(ruleExample(writing)).toBe(
      "Logging 5 minutes or more on a scheduled day counts as met; 20 minutes or more counts as the full target. Example: 13 minutes meets the minimum, not the full target.",
    );
    expect(ruleExample({ kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" })).toContain(
      "stays that way, even if the next day goes better",
    );
    expect(ruleExample({ kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" })).toContain("never counts as kept");
  });
});

describe("rule validation", () => {
  it("rejects a minimum above the target and duplicate weekdays", () => {
    expect(HabitRuleSchema.safeParse({ ...writing, measure: { type: "duration", minimum: 30, target: 20 } }).success).toBe(false);
    expect(HabitRuleSchema.safeParse({ ...writing, schedule: { type: "weekdays", days: [1, 1] } }).success).toBe(false);
    expect(HabitRuleSchema.safeParse({ ...writing, schedule: { type: "weekly", targetDays: 8 } }).success).toBe(false);
  });

  it("accepts the three kinds", () => {
    expect(HabitRuleSchema.safeParse(writing).success).toBe(true);
    expect(HabitRuleSchema.safeParse({ kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" }).success).toBe(true);
    expect(HabitRuleSchema.safeParse({ kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" }).success).toBe(true);
    expect(HabitRuleSchema.safeParse({ kind: "quit", statement: "" }).success).toBe(false);
  });
});
