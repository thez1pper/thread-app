import { describe, expect, it } from "vitest";
import { addDays, daysBetween, eachDay, isLocalDate, localDateOf, weekEndOf, weekStartOf, weekdayOf } from "../src/calendar.js";

const BERLIN = "Europe/Berlin";

describe("localDateOf", () => {
  it("uses the planning time zone, not UTC", () => {
    const instant = new Date("2026-11-26T02:00:00Z");
    expect(localDateOf(instant, BERLIN)).toBe("2026-11-26");
    expect(localDateOf(instant, "America/Los_Angeles")).toBe("2026-11-25");
    expect(localDateOf(instant, "UTC")).toBe("2026-11-26");
  });

  it("switches days at local midnight", () => {
    expect(localDateOf(new Date("2026-11-25T22:59:59Z"), BERLIN)).toBe("2026-11-25"); // 23:59:59 CET
    expect(localDateOf(new Date("2026-11-25T23:00:00Z"), BERLIN)).toBe("2026-11-26"); // 00:00:00 CET
  });

  it("keeps DST transition days as single days (spring forward, 23 h)", () => {
    expect(localDateOf(new Date("2026-03-28T22:59:00Z"), BERLIN)).toBe("2026-03-28"); // 23:59 CET
    expect(localDateOf(new Date("2026-03-28T23:30:00Z"), BERLIN)).toBe("2026-03-29"); // 00:30 CET
    expect(localDateOf(new Date("2026-03-29T01:30:00Z"), BERLIN)).toBe("2026-03-29"); // 03:30 CEST (02:30 never exists)
    expect(localDateOf(new Date("2026-03-29T21:59:00Z"), BERLIN)).toBe("2026-03-29"); // 23:59 CEST
    expect(localDateOf(new Date("2026-03-29T22:00:00Z"), BERLIN)).toBe("2026-03-30");
  });

  it("keeps DST transition days as single days (fall back, 25 h)", () => {
    expect(localDateOf(new Date("2026-10-24T22:30:00Z"), BERLIN)).toBe("2026-10-25"); // 00:30 CEST
    expect(localDateOf(new Date("2026-10-25T00:30:00Z"), BERLIN)).toBe("2026-10-25"); // 02:30 CEST (first time)
    expect(localDateOf(new Date("2026-10-25T01:30:00Z"), BERLIN)).toBe("2026-10-25"); // 02:30 CET (second time)
    expect(localDateOf(new Date("2026-10-25T22:59:00Z"), BERLIN)).toBe("2026-10-25"); // 23:59 CET
    expect(localDateOf(new Date("2026-10-25T23:00:00Z"), BERLIN)).toBe("2026-10-26");
  });
});

describe("date arithmetic", () => {
  it("adds days across month, year and DST boundaries", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("computes distances and weekdays", () => {
    expect(daysBetween("2026-11-20", "2026-11-26")).toBe(6);
    expect(daysBetween("2026-11-26", "2026-11-20")).toBe(-6);
    expect(weekdayOf("2026-11-26")).toBe(4); // Thursday
    expect(weekdayOf("2026-11-29")).toBe(0); // Sunday
  });

  it("finds week boundaries for different week starts", () => {
    expect(weekStartOf("2026-11-26", 1)).toBe("2026-11-23"); // Monday start
    expect(weekEndOf("2026-11-26", 1)).toBe("2026-11-29");
    expect(weekStartOf("2026-11-29", 1)).toBe("2026-11-23"); // Sunday belongs to the Monday week
    expect(weekStartOf("2026-11-30", 1)).toBe("2026-11-30"); // next Monday starts a new week
    expect(weekStartOf("2026-11-26", 0)).toBe("2026-11-22"); // Sunday start
    expect(weekStartOf("2026-11-29", 0)).toBe("2026-11-29"); // Sunday starts its own week
    expect(weekStartOf("2026-11-28", 6)).toBe("2026-11-28"); // Saturday start
  });

  it("enumerates inclusive ranges and validates dates", () => {
    expect(eachDay("2026-11-28", "2026-12-01")).toEqual(["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(eachDay("2026-11-28", "2026-11-27")).toEqual([]);
    expect(isLocalDate("2026-02-29")).toBe(false);
    expect(isLocalDate("2028-02-29")).toBe(true);
    expect(isLocalDate("2026-13-01")).toBe(false);
    expect(isLocalDate("26-11-01")).toBe(false);
  });
});
