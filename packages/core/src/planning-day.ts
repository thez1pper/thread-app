// The planning day. By default it is the calendar day in the planning time zone; with a day start
// after midnight (e.g. 04:00) the hours before it still belong to the previous planning day.
// Habit periods, check-ins and Today follow this; calendar dates in Plan are calendar dates.
import { localDateOf, type LocalDate } from "./calendar.js";
import { minuteOf } from "./plan.js";

export interface DayStartSettings {
  timezone: string;
  /** 0–359; undefined/null means midnight. */
  dayStartMinute?: number | null;
}

export const DAY_START_MAX_MINUTE = 359;

/** Planning date of an instant: the local date of (instant − day start). */
export function planningDateOf(instant: Date, settings: DayStartSettings): LocalDate {
  const shift = (settings.dayStartMinute ?? 0) * 60_000;
  return localDateOf(shift === 0 ? instant : new Date(instant.getTime() - shift), settings.timezone);
}

/** Minute within the planning day (may exceed 1439 after midnight when the day starts later). */
export function planningMinuteOf(instant: Date, settings: DayStartSettings): number {
  const m = minuteOf(instant, settings.timezone);
  const start = settings.dayStartMinute ?? 0;
  return m < start ? m + 1440 : m;
}
