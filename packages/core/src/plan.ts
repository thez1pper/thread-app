// Planner logic: time blocks in planning minutes of a planning day. Pure functions.
import type { LocalDate } from "./calendar.js";

export type BlockStatus = "planned" | "started" | "done" | "skipped";

export interface BlockLike {
  id: string;
  localDate: LocalDate;
  /** 0–1439 */
  startMinute: number;
  /** 5–720 */
  durationMin: number;
  status: BlockStatus;
}

const minuteFormatters = new Map<string, Intl.DateTimeFormat>();

/** Minute of the planning day (0–1439) for an instant in the given time zone. */
export function minuteOf(instant: Date, timeZone: string): number {
  let fmt = minuteFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    minuteFormatters.set(timeZone, fmt);
  }
  const parts = fmt.formatToParts(instant);
  const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return (pick("hour") % 24) * 60 + pick("minute");
}

/** End minute, capped at the end of the day. */
export function blockEnd(b: Pick<BlockLike, "startMinute" | "durationMin">): number {
  return Math.min(1440, b.startMinute + b.durationMin);
}

export function formatMinute(m: number): string {
  const h = Math.floor(m / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function blocksOverlap(a: Pick<BlockLike, "startMinute" | "durationMin">, b: Pick<BlockLike, "startMinute" | "durationMin">): boolean {
  return a.startMinute < blockEnd(b) && b.startMinute < blockEnd(a);
}

export function sortBlocks<T extends BlockLike>(blocks: T[]): T[] {
  return [...blocks].sort((x, y) => x.localDate.localeCompare(y.localDate) || x.startMinute - y.startMinute || x.id.localeCompare(y.id));
}

/**
 * The block to show on Today: a block that is running (started, or whose time window contains now)
 * wins; otherwise the next planned block of the day; otherwise null. Done/skipped blocks never count.
 */
export function nextBlock<T extends BlockLike>(blocks: T[], today: LocalDate, nowMinute: number): T | null {
  const open = sortBlocks(blocks.filter((b) => b.localDate === today && b.status !== "done" && b.status !== "skipped"));
  const started = open.find((b) => b.status === "started");
  if (started) return started;
  const running = open.find((b) => b.startMinute <= nowMinute && nowMinute < blockEnd(b));
  if (running) return running;
  return open.find((b) => b.startMinute >= nowMinute) ?? null;
}
