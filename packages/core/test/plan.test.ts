import { describe, expect, it } from "vitest";
import { blocksOverlap, formatMinute, minuteOf, nextBlock, type BlockLike } from "../src/plan.js";

const b = (id: string, startMinute: number, durationMin: number, status: BlockLike["status"] = "planned", localDate = "2026-11-26"): BlockLike => ({
  id,
  localDate,
  startMinute,
  durationMin,
  status,
});

describe("minuteOf", () => {
  it("uses the planning time zone", () => {
    const t = new Date("2026-11-26T12:34:00Z");
    expect(minuteOf(t, "Europe/Berlin")).toBe(13 * 60 + 34);
    expect(minuteOf(t, "UTC")).toBe(12 * 60 + 34);
    expect(minuteOf(t, "America/Los_Angeles")).toBe(4 * 60 + 34);
  });
  it("handles midnight and DST days without 24:00", () => {
    expect(minuteOf(new Date("2026-11-25T23:00:00Z"), "Europe/Berlin")).toBe(0); // 00:00 CET
    expect(minuteOf(new Date("2026-03-29T01:30:00Z"), "Europe/Berlin")).toBe(3 * 60 + 30); // 03:30 CEST
    expect(minuteOf(new Date("2026-10-25T01:30:00Z"), "Europe/Berlin")).toBe(2 * 60 + 30); // 02:30 CET (second time)
  });
});

describe("nextBlock", () => {
  const day = [b("a", 540, 60), b("b", 840, 90), b("c", 1020, 30), b("done", 600, 30, "done"), b("other", 0, 30, "planned", "2026-11-27")];

  it("prefers a running block, then the next planned one, and ignores done/skipped and other days", () => {
    expect(nextBlock(day, "2026-11-26", 500)?.id).toBe("a"); // before everything
    expect(nextBlock(day, "2026-11-26", 570)?.id).toBe("a"); // inside a
    expect(nextBlock(day, "2026-11-26", 620)?.id).toBe("b"); // 'done' block is skipped
    expect(nextBlock(day, "2026-11-26", 900)?.id).toBe("b"); // inside b
    expect(nextBlock(day, "2026-11-26", 1000)?.id).toBe("c");
    expect(nextBlock(day, "2026-11-26", 1100)).toBeNull(); // after the last block
    expect(nextBlock(day, "2026-11-28", 0)).toBeNull();
  });

  it("a started block wins even outside its window", () => {
    const blocks = [b("late", 540, 60, "started"), b("next", 700, 30)];
    expect(nextBlock(blocks, "2026-11-26", 720)?.id).toBe("late");
  });
});

describe("helpers", () => {
  it("detects overlaps and formats minutes", () => {
    expect(blocksOverlap(b("x", 600, 60), b("y", 630, 30))).toBe(true);
    expect(blocksOverlap(b("x", 600, 60), b("y", 660, 30))).toBe(false);
    expect(formatMinute(0)).toBe("00:00");
    expect(formatMinute(840)).toBe("14:00");
    expect(formatMinute(1439)).toBe("23:59");
  });
});
