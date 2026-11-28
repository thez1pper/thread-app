import { formatDate } from "../habits/format";

/** The week's periods as squares; every square also carries its state as text for tooltips and screen readers. */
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
