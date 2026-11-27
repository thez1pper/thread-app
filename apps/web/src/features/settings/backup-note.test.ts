import { describe, expect, it } from "vitest";
import { backupDue } from "./backup-note";

const now = new Date("2026-11-27T12:00:00Z");

describe("backupDue", () => {
  it("is quiet for a young workspace, due without any export after two weeks, and again 30 days after the last one", () => {
    expect(backupDue(null, null, now)).toBe(false);
    expect(backupDue(null, "2026-11-20T00:00:00Z", now)).toBe(false);
    expect(backupDue(null, "2026-11-01T00:00:00Z", now)).toBe(true);
    expect(backupDue("2026-11-10T00:00:00Z", "2026-11-01T00:00:00Z", now)).toBe(false);
    expect(backupDue("2026-10-01T00:00:00Z", "2026-09-01T00:00:00Z", now)).toBe(true);
  });
});
