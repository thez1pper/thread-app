import type { PeriodResult } from "@thread/core";
import { periodLabel, STATE_LABEL } from "./format";

/** Last N periods as coloured squares; every square also carries its state as text for screen readers and tooltips. */
export function PeriodStrip({ periods, count = 14 }: { periods: PeriodResult[]; count?: number }) {
  const slice = periods.slice(-count);
  return (
    <div>
      <ol className="strip" aria-label={`Last ${slice.length} periods`}>
        {slice.map((p) => (
          <li key={p.key} className={`sq sq-${p.state}`} title={`${periodLabel(p)} · ${STATE_LABEL[p.state]}`}>
            <span className="visually-hidden">
              {periodLabel(p)}: {STATE_LABEL[p.state]}
            </span>
          </li>
        ))}
      </ol>
      <div className="legend">
        <span>
          <i className="sq-met_full" /> full target
        </span>
        <span>
          <i className="sq-met" /> met (minimum)
        </span>
        <span>
          <i className="sq-missed" /> missed
        </span>
        <span>
          <i className="sq-not_logged" /> not logged
        </span>
        <span>
          <i className="sq-pending" /> pending
        </span>
      </div>
    </div>
  );
}
