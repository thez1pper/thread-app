// Small dependency-free SVG charts. Every chart carries its numbers as text (title + hidden table),
// so colour is never the only channel.
import { countsSentence, WEEKDAY_SHORT, type Counts } from "@thread/core";
import { formatDate } from "../habits/format";

const COLORS = { metFull: "var(--st-full)", met: "var(--st-met)", missed: "var(--st-missed)", notLogged: "var(--st-nolog-line)", pending: "var(--st-pending)" } as const;

export function WeekBars({ weeks, height = 90 }: { weeks: Array<Counts & { weekStart: string }>; height?: number }) {
  const max = Math.max(1, ...weeks.map((w) => w.scheduled));
  const barW = 100 / Math.max(1, weeks.length);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" role="img" aria-label="Weekly results, oldest to newest">
        {weeks.map((w, i) => {
          const x = i * barW + barW * 0.15;
          const bw = barW * 0.7;
          const unit = height / max;
          let y = height;
          const seg = (n: number, color: string, dashed = false) => {
            if (n <= 0) return null;
            const h = n * unit;
            y -= h;
            return <rect key={`${w.weekStart}-${color}`} x={x} y={y} width={bw} height={h - 0.6} fill={dashed ? "transparent" : color} stroke={dashed ? color : "none"} strokeDasharray={dashed ? "1.5 1" : undefined} strokeWidth={dashed ? 0.6 : 0} />;
          };
          return (
            <g key={w.weekStart}>
              <title>
                {formatDate(w.weekStart, { month: "short", day: "numeric" })}: {countsSentence(w, "period")}
              </title>
              {seg(w.metFull, COLORS.metFull)}
              {seg(w.met - w.metFull, COLORS.met)}
              {seg(w.missed, COLORS.missed)}
              {seg(w.notLogged, COLORS.notLogged, true)}
              {seg(w.pending, COLORS.pending, true)}
            </g>
          );
        })}
      </svg>
      <div className="axis" aria-hidden="true">
        {weeks.map((w) => (
          <span key={w.weekStart}>{formatDate(w.weekStart, { month: "short", day: "numeric" })}</span>
        ))}
      </div>
      <table className="visually-hidden">
        <caption>Weekly results</caption>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.weekStart}>
              <th scope="row">{w.weekStart}</th>
              <td>{countsSentence(w, "period")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function WeekdayBars({ weekdays, weekStart = 1 }: { weekdays: Array<Counts & { weekday: number }>; weekStart?: number }) {
  const order = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
  const days = order.map((d) => weekdays[d]!);
  return (
    <figure className="chart">
      <div className="weekday-bars" role="img" aria-label="Met share by weekday">
        {days.map((d) => {
          const closed = d.scheduled;
          const share = closed > 0 ? d.met / closed : 0;
          return (
            <div key={d.weekday} className="wd" title={`${WEEKDAY_SHORT[d.weekday]}: ${d.met} of ${closed} met`}>
              <div className="track">
                <div className="fill" style={{ height: `${Math.round(share * 100)}%`, background: closed === 0 ? "transparent" : share >= 0.75 ? COLORS.metFull : share >= 0.4 ? COLORS.met : COLORS.missed }} />
              </div>
              <span className="lab">{WEEKDAY_SHORT[d.weekday]}</span>
              <span className="num">{closed === 0 ? "–" : `${d.met}/${closed}`}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

export function HourBars({ hours, window }: { hours: number[]; window: { fromHour: number; toHour: number; count: number } | null }) {
  const max = Math.max(1, ...hours);
  const inWindow = (h: number) => {
    if (!window) return false;
    const { fromHour, toHour } = window;
    return fromHour < toHour ? h >= fromHour && h < toHour : h >= fromHour || h < toHour;
  };
  return (
    <figure className="chart">
      <svg viewBox="0 0 96 40" preserveAspectRatio="none" role="img" aria-label="Lapses and urges by hour of day">
        {hours.map((n, h) => (
          <g key={h}>
            <title>{`${String(h).padStart(2, "0")}:00 – ${n}`}</title>
            <rect x={h * 4 + 0.5} y={40 - (n / max) * 36} width={3} height={(n / max) * 36} fill={inWindow(h) ? COLORS.missed : "rgba(255,255,255,0.25)"} />
          </g>
        ))}
      </svg>
      <div className="axis" aria-hidden="true">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
    </figure>
  );
}

export function StripWeek({ periods }: { periods: Array<{ key: string; state: string; start: string; scope: string }> }) {
  return (
    <ol className="strip strip-7" aria-label="Days of the week">
      {periods.map((p) => (
        <li key={p.key} className={`sq sq-${p.state}`} title={`${formatDate(p.start, { weekday: "short", day: "numeric" })}: ${p.state.replace("_", " ")}`}>
          <span className="visually-hidden">
            {p.start}: {p.state.replace("_", " ")}
          </span>
        </li>
      ))}
    </ol>
  );
}
