import { WEEKDAY_NAMES, type HabitDetailDto } from "@thread/core";
import { useHabitStats } from "../../api/review";
import { Card } from "../../design/components";
import { HourBars, WeekBars, WeekdayBars } from "../review/Charts";
import { CalendarGrid } from "./CalendarGrid";

const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Charts live here and in the review – never on Today. */
export function HabitStats({ habit, weekStart }: { habit: HabitDetailDto; weekStart: number }) {
  const stats = useHabitStats(habit.id, 12);
  if (!stats.data) return null;
  const s = stats.data;
  const dayScope = s.weekdays.some((w) => w.scheduled > 0);
  const riskTotal = s.riskHours.reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="section">
        <span>Last 12 weeks</span>
        <span>met · full target · missed · not logged</span>
      </div>
      <Card>
        {dayScope ? <CalendarGrid periods={habit.periods} weekStart={weekStart} today={habit.today} /> : null}
        <WeekBars weeks={s.weeks} />
        <div className="legend">
          <span>
            <i className="sq-met_full" /> full target
          </span>
          <span>
            <i className="sq-met" /> met
          </span>
          <span>
            <i className="sq-missed" /> missed
          </span>
          <span>
            <i className="sq-not_logged" /> not logged
          </span>
          <span>
            <i className="sq-pending" /> open
          </span>
        </div>
      </Card>
      {dayScope ? (
        <>
          <div className="section">
            <span>By weekday</span>
            <span>
              {s.bestWeekday !== null && s.worstWeekday !== null ? `strongest ${WEEKDAY_NAMES[s.bestWeekday]} · weakest ${WEEKDAY_NAMES[s.worstWeekday]}` : "not enough data yet"}
            </span>
          </div>
          <Card>
            <WeekdayBars weekdays={s.weekdays} weekStart={weekStart} />
          </Card>
        </>
      ) : null}
      {riskTotal > 0 ? (
        <>
          <div className="section">
            <span>{habit.kind === "quit" ? "Risk hours" : "When it slips"}</span>
            <span>{s.riskWindow ? `${pad(s.riskWindow.fromHour)} – ${pad(s.riskWindow.toHour)} · ${s.riskWindow.count} of ${riskTotal}` : ""}</span>
          </div>
          <Card>
            <HourBars hours={s.riskHours} window={s.riskWindow} />
            <p className="muted" style={{ margin: "6px 0 0" }}>
              {habit.kind === "quit"
                ? "Hours of logged lapses and urges. Use them to plan your next move before the high-risk window, not after."
                : "Hours at which you logged “not today”."}
            </p>
          </Card>
        </>
      ) : null}
    </>
  );
}
