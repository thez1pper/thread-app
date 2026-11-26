import { describe, expect, it } from "vitest";
import { NoteCreateSchema, SettingsUpdateSchema, TimeZoneSchema, WeekStartSchema } from "../src/index.js";

describe("TimeZoneSchema", () => {
  it("accepts IANA zones and UTC", () => {
    expect(TimeZoneSchema.parse("Europe/Berlin")).toBe("Europe/Berlin");
    expect(TimeZoneSchema.parse("UTC")).toBe("UTC");
  });
  it("rejects unknown zones", () => {
    expect(TimeZoneSchema.safeParse("Mars/Olympus").success).toBe(false);
    expect(TimeZoneSchema.safeParse("").success).toBe(false);
  });
});

describe("WeekStartSchema", () => {
  it("accepts 0..6 only", () => {
    expect(WeekStartSchema.safeParse(0).success).toBe(true);
    expect(WeekStartSchema.safeParse(6).success).toBe(true);
    expect(WeekStartSchema.safeParse(7).success).toBe(false);
    expect(WeekStartSchema.safeParse(1.5).success).toBe(false);
  });
});

describe("SettingsUpdateSchema", () => {
  it("requires at least one field", () => {
    expect(SettingsUpdateSchema.safeParse({}).success).toBe(false);
    expect(SettingsUpdateSchema.safeParse({ weekStart: 0 }).success).toBe(true);
  });
});

describe("NoteCreateSchema", () => {
  it("drops client-supplied ownership fields", () => {
    const parsed = NoteCreateSchema.parse({ body: "x", owner_id: "22222222-2222-2222-2222-222222222222", ownerId: "y" });
    expect(parsed).toEqual({ body: "x" });
  });
});
