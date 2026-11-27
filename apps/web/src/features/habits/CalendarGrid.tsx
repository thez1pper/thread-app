import { addDays, weekStartOf, WEEKDAY_NAMES, type PeriodResult } from "@thread/core";
import { STATE_LABEL } from "./format";

/**
 * One square per day for the last N weeks (day-scoped habits): the same colours as everywhere else,
 * unscheduled days faint, future days empty. Numbers stay in the text next to it – this is orientation, not a score.
 */
export function CalendarGrid({ periods, weekStart, today, weeks = 12 }: { periods: PeriodResult[]; weekStart: number; today: string; weeks?: number }) {
  const byDay = new Map(periods.filter((p) => p.scope === "day").map((p) => [p.start, p] as const));
  const lastStart = weekStartOf(today, weekStart);
  const columns = Array.from({ length: weeks }, (_, i) => addDays(lastStart, -7 * (weeks - 1 - i)));
  const rows = [0, 1, 2, 3, 4, 5, 6];
  return (
    <div className="calgrid" role="img" aria-label={`Last ${weeks} weeks, one square per scheduled day`}>
      <div className="calgrid-labels" aria-hidden="true">
        {rows.map((r) => (
          <span key={r}>{r % 2 === 0 ? WEEKDAY_NAMES[(weekStart + r) % 7]?.slice(0, 2) : ""}</span>
        ))}
      </div>
      <div className="calgrid-cols">
        {columns.map((ws) => (
          <div key={ws} className="calgrid-col">
            {rows.map((r) => {
              const d = addDays(ws, r);
              const p = byDay.get(d);
              const cls = p ? `sq-${p.state}` : d > today ? "cal-future" : "cal-none";
              return <i key={d} className={`cal ${cls}`} title={p ? `${d} · ${STATE_LABEL[p.state]}` : d > today ? undefined : `${d} · not scheduled`} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
