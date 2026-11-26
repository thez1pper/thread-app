import { formatMinute } from "@thread/core";

export { formatMinute };

/** "HH:MM" → planning minute; null when not parseable. */
export function timeToMinute(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function rangeText(startMinute: number, durationMin: number): string {
  return `${formatMinute(startMinute)} – ${formatMinute(Math.min(1439, startMinute + durationMin))}`;
}

export const DURATIONS = [15, 25, 30, 45, 60, 90, 120, 180];

export function todayLocal(): string {
  // Client-side date only for navigation defaults; the server decides the planning day.
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
