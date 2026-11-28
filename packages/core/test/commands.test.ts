import { describe, expect, it } from "vitest";
import { describeCommand, parseClock, parseCommand, parseRange, resolveDateWord } from "../src/commands.js";

// 2026-11-26 is a Thursday. The parser only ever sees this server-provided date, never the device clock.
const ctx = { today: "2026-11-26", weekStart: 1 };

describe("date words", () => {
  it("resolves today, tomorrow and weekdays strictly after today", () => {
    expect(resolveDateWord("today", ctx.today)).toBe("2026-11-26");
    expect(resolveDateWord("tomorrow", ctx.today)).toBe("2026-11-27");
    expect(resolveDateWord("fri", ctx.today)).toBe("2026-11-27");
    expect(resolveDateWord("Friday", ctx.today)).toBe("2026-11-27");
    expect(resolveDateWord("thu", ctx.today)).toBe("2026-12-03"); // the same weekday means next week
    expect(resolveDateWord("mon", ctx.today)).toBe("2026-11-30");
    expect(resolveDateWord("2026-12-24", ctx.today)).toBe("2026-12-24");
    expect(resolveDateWord("report", ctx.today)).toBeNull();
  });
});

describe("clock and ranges", () => {
  it("reads 24h, 12h and bare hours", () => {
    expect(parseClock("14:00")).toBe(840);
    expect(parseClock("9")).toBe(540);
    expect(parseClock("9:30")).toBe(570);
    expect(parseClock("2pm")).toBe(840);
    expect(parseClock("12am")).toBe(0);
    expect(parseClock("14h")).toBe(840);
    expect(parseClock("25:00")).toBeNull();
    expect(parseClock("9:75")).toBeNull();
    expect(parseClock("abc")).toBeNull();
  });
  it("reads ranges and treats an end before the start as until midnight", () => {
    expect(parseRange("9-11")).toEqual({ startMinute: 540, durationMin: 120 });
    expect(parseRange("14:00-15:30")).toEqual({ startMinute: 840, durationMin: 90 });
    expect(parseRange("9am–11am")).toEqual({ startMinute: 540, durationMin: 120 });
    expect(parseRange("22-1")).toEqual({ startMinute: 1320, durationMin: 120 });
    expect(parseRange("9")).toBeNull();
    expect(parseRange("deep-work")).toBeNull();
  });
});

describe("parseCommand", () => {
  it("task: title, due date, time and project in any order", () => {
    expect(parseCommand("task Report tomorrow 14:00 #Work", ctx)).toEqual({ kind: "task", title: "Report", dueDate: "2026-11-27", startMinute: 840, projectName: "Work" });
    expect(parseCommand("task Call mum fri", ctx)).toEqual({ kind: "task", title: "Call mum", dueDate: "2026-11-27", startMinute: null, projectName: null });
    expect(parseCommand("todo #Home fix the tap", ctx)).toEqual({ kind: "task", title: "fix the tap", dueDate: null, startMinute: null, projectName: "Home" });
    expect(parseCommand("task Renew passport 2026-12-24", ctx)).toMatchObject({ kind: "task", dueDate: "2026-12-24" });
    // A number that is not a clock stays in the title.
    expect(parseCommand("task Buy 3 apples", ctx)).toMatchObject({ kind: "task", title: "Buy 3 apples", startMinute: null });
  });

  it("check in by label, without touching the habit itself", () => {
    expect(parseCommand("check in focus", ctx)).toEqual({ kind: "checkin", query: "focus" });
    expect(parseCommand("checkin Walk", ctx)).toEqual({ kind: "checkin", query: "Walk" });
    expect(parseCommand("done walk", ctx)).toEqual({ kind: "checkin", query: "walk" });
    expect(parseCommand("check in", ctx)).toEqual({ kind: "checkin", query: "" });
  });

  it("block: range, optional date, the rest is the title", () => {
    expect(parseCommand("block 9-11 Deep work", ctx)).toEqual({ kind: "block", title: "Deep work", date: "2026-11-26", startMinute: 540, durationMin: 120 });
    expect(parseCommand("block tomorrow 14:00-15:30 Writing", ctx)).toEqual({ kind: "block", title: "Writing", date: "2026-11-27", startMinute: 840, durationMin: 90 });
    expect(parseCommand("block Writing mon 7:30-8", ctx)).toEqual({ kind: "block", title: "Writing", date: "2026-11-30", startMinute: 450, durationMin: 30 });
    // Without a range it is not a block – it falls back to search.
    expect(parseCommand("block Writing", ctx)).toEqual({ kind: "search", query: "Writing" });
  });

  it("note, go and search", () => {
    expect(parseCommand("note Mornings are dark", ctx)).toEqual({ kind: "note", body: "Mornings are dark" });
    expect(parseCommand("go plan", ctx)).toEqual({ kind: "go", target: "plan" });
    expect(parseCommand("open settings", ctx)).toEqual({ kind: "go", target: "settings" });
    expect(parseCommand("Review", ctx)).toEqual({ kind: "go", target: "review" });
    expect(parseCommand("dentist", ctx)).toEqual({ kind: "search", query: "dentist" });
    expect(parseCommand("   ", ctx)).toEqual({ kind: "search", query: "" });
  });

  it("describes what Enter will do", () => {
    expect(describeCommand(parseCommand("task Report tomorrow 14:00 #Work", ctx))).toBe("Add task “Report” due 2026-11-27 with a block at 14:00 in #Work");
    expect(describeCommand(parseCommand("block 9-11 Deep work", ctx))).toBe("Add block “Deep work” on 2026-11-26, 120 min");
    expect(describeCommand(parseCommand("x", ctx))).toMatch(/Type to search/);
  });
});
