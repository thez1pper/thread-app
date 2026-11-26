import type { EntryType, HabitDto, HabitKind, PeriodResult, PeriodState } from "@thread/core";
import type { BadgeTone } from "../../design/components";

export const KIND_LABEL: Record<HabitKind, string> = { build: "Build", reduce: "Reduce", quit: "Quit" };
export const KIND_TONE: Record<HabitKind, BadgeTone> = { build: "build", reduce: "reduce", quit: "quit" };

export const ENTRY_LABEL: Record<EntryType, string> = {
  build_done: "done",
  build_skip: "not today",
  reduce_event: "event",
  reduce_close: "closed · total",
  quit_kept: "kept",
  quit_broke: "broke",
};

export const STATE_LABEL: Record<PeriodState, string> = {
  pending: "Pending",
  met: "Met",
  met_full: "Full target",
  missed: "Missed",
  not_logged: "Not logged",
};

export function streakText(h: HabitDto): string {
  const s = h.streaks;
  if (h.kind === "build") return `Streak ${s.participation} · full target ${s.full}`;
  return `Streak ${s.participation}`;
}

export type Measure = "boolean" | "duration" | "quantity" | "count";

export function amountText(value: number, measure: Measure, unit?: string | null): string {
  const n = Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (measure === "duration") return `${n} min`;
  if (measure === "quantity") return `${n}${unit ? ` ${unit}` : ""}`;
  return n;
}

/** One line describing where the current period stands. Never calls an open period a failure. */
export function progressText(p: PeriodResult): string {
  const pr = p.progress;
  if (pr.kind === "build") {
    if (pr.targetDays !== undefined) {
      return `${pr.metDays ?? 0} of ${pr.targetDays} days this week${pr.fullDays ? ` · ${pr.fullDays} at full target` : ""}`;
    }
    if (pr.measure === "boolean") return p.state === "pending" ? "Not checked in yet" : STATE_LABEL[p.state];
    const unit = pr.measure === "duration" ? "min" : (pr.unit ?? "");
    const parts = [`${amountText(pr.value, pr.measure, pr.unit)} / ${pr.target} ${unit}`.trim()];
    if (p.state === "met") parts.push("minimum met · target not reached");
    else if (p.state === "met_full") parts.push("full target");
    else if (p.state === "pending") parts.push(`minimum ${pr.minimum} ${unit}`.trim());
    return parts.join(" · ");
  }
  if (pr.kind === "reduce") {
    const unit = pr.measure === "duration" ? "min" : "";
    const recorded = `${amountText(pr.eventsTotal, pr.measure)} / ${pr.max} ${unit}`.trim();
    if (pr.over) return `${recorded} · over the limit`;
    if (pr.confirmedTotal !== null) return `closed at ${amountText(pr.confirmedTotal, pr.measure)} ${unit} · met`.trim();
    return `${recorded} recorded · unconfirmed`;
  }
  if (pr.broke) return "Broke my rule";
  if (pr.kept) return "Kept my rule";
  return p.state === "pending" ? "Not checked in yet" : STATE_LABEL[p.state];
}

export function periodLabel(p: PeriodResult): string {
  if (p.scope === "day") return formatDate(p.start, { weekday: "short", month: "short", day: "numeric" });
  return `${formatDate(p.start, { month: "short", day: "numeric" })} – ${formatDate(p.end, { month: "short", day: "numeric" })}`;
}

export function formatDate(localDate: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { timeZone: "UTC", ...opts }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}
