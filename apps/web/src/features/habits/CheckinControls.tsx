import type { CheckinDto, EntryType, HabitDto } from "@thread/core";
import { useState } from "react";
import { newClientEntryId, useCheckin, useDeleteCheckin, type CheckinInput } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button } from "../../design/components";
import { progressText, STATE_LABEL } from "./format";

/** Check-in controls for the habit's current period. The client id is fixed per action so retries stay idempotent. */
export function CheckinControls({ habit, entries }: { habit: HabitDto; entries: CheckinDto[] }) {
  const checkin = useCheckin();
  const remove = useDeleteCheckin();
  const [pending, setPending] = useState<CheckinInput | null>(null);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [closeTotal, setCloseTotal] = useState<string | null>(null);

  const current = habit.current;
  if (!current) return <div className="muted">Not scheduled today.</div>;
  const today = habit.today;
  const rule = habit.rule;

  const send = (entryType: EntryType, value: number | null = null, extra: Partial<CheckinInput> = {}) => {
    const input: CheckinInput = { clientEntryId: newClientEntryId(), habitId: habit.id, entryType, localDate: today, value, ...extra };
    setPending(input);
    checkin.mutate(input, { onSuccess: () => setPending(null) });
  };
  const retry = () => pending && checkin.mutate(pending, { onSuccess: () => setPending(null) });
  const undo = (entry: CheckinDto) => remove.mutate({ id: entry.id });

  const failure = checkin.isError && pending ? describeError(checkin.error) : null;
  const busy = checkin.isPending || remove.isPending;
  const status = <div className={`state state-${current.state}`}>{progressText(current)}</div>;

  let controls: React.ReactNode = null;

  if (habit.kind === "build" && rule?.kind === "build") {
    const measure = rule.measure;
    const done = entries.filter((e) => e.entryType === "build_done");
    const skipped = entries.some((e) => e.entryType === "build_skip");
    if (measure.type === "boolean") {
      controls =
        done.length > 0 ? (
          <div className="row">
            <span className="chip chip-ok">Done ✓</span>
            <Button size="sm" variant="ghost" onClick={() => undo(done[done.length - 1]!)} disabled={busy}>
              Undo
            </Button>
          </div>
        ) : skipped ? (
          <div className="row">
            <span className="chip chip-bad">Not today</span>
            <Button size="sm" variant="ghost" onClick={() => undo(entries.find((e) => e.entryType === "build_skip")!)} disabled={busy}>
              Undo
            </Button>
          </div>
        ) : (
          <div className="row">
            <Button variant="primary" onClick={() => send("build_done")} disabled={busy}>
              Done today
            </Button>
            <Button onClick={() => send("build_skip")} disabled={busy}>
              Not today
            </Button>
          </div>
        );
    } else {
      const unit = measure.type === "duration" ? "min" : measure.unit;
      const minimum = measure.minimum ?? measure.target;
      const quick = [...new Set([minimum, measure.target])];
      controls = (
        <div className="stack">
          <div className="row wrap">
            {quick.map((q) => (
              <button key={q} type="button" className="chip chip-btn" disabled={busy} onClick={() => send("build_done", q)}>
                +{q} {unit}
              </button>
            ))}
            <input
              className="input input-sm"
              inputMode="decimal"
              placeholder={`${unit}`}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              aria-label={`Amount in ${unit}`}
            />
            <Button
              size="sm"
              variant="primary"
              disabled={busy || custom.trim() === "" || !Number.isFinite(Number(custom))}
              onClick={() => {
                send("build_done", Number(custom));
                setCustom("");
              }}
            >
              Log
            </Button>
            {current.state === "pending" && !skipped ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => send("build_skip")}>
                Not today
              </Button>
            ) : null}
          </div>
          {done.length > 0 ? (
            <div className="muted">
              Logged today: {done.map((e) => `${e.value ?? 0} ${unit}`).join(" + ")}
              <Button size="sm" variant="ghost" onClick={() => undo(done[done.length - 1]!)} disabled={busy}>
                Undo last
              </Button>
            </div>
          ) : null}
        </div>
      );
    }
  }

  if (habit.kind === "reduce" && rule?.kind === "reduce") {
    const pr = current.progress.kind === "reduce" ? current.progress : null;
    const unit = rule.limit.measure === "duration" ? "min" : "";
    const closed = pr?.confirmedTotal !== null && pr?.confirmedTotal !== undefined;
    const period = rule.period;
    controls = (
      <div className="stack">
        <div className="progress" aria-hidden="true">
          <i style={{ width: `${Math.min(100, ((pr?.eventsTotal ?? 0) / rule.limit.max) * 100)}%` }} className={pr?.over ? "over" : ""} />
        </div>
        <div className="row wrap">
          <input className="input input-sm" inputMode="decimal" placeholder={unit || "count"} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Amount" />
          <Button
            size="sm"
            disabled={busy || custom.trim() === "" || !Number.isFinite(Number(custom))}
            onClick={() => {
              send("reduce_event", Number(custom));
              setCustom("");
            }}
          >
            + Event
          </Button>
          {rule.limit.measure === "count" ? (
            <Button size="sm" disabled={busy} onClick={() => send("reduce_event", 1)}>
              +1
            </Button>
          ) : null}
          {!closed && !pr?.over ? (
            closeTotal === null ? (
              <Button size="sm" variant="primary" disabled={busy} onClick={() => setCloseTotal(String(pr?.eventsTotal ?? 0))}>
                Close the {period}
              </Button>
            ) : (
              <span className="row">
                <input className="input input-sm" inputMode="decimal" value={closeTotal} onChange={(e) => setCloseTotal(e.target.value)} aria-label={`Actual total in ${unit || "count"}`} />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !Number.isFinite(Number(closeTotal))}
                  onClick={() => {
                    send("reduce_close", Number(closeTotal));
                    setCloseTotal(null);
                  }}
                >
                  Confirm total
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCloseTotal(null)}>
                  Cancel
                </Button>
              </span>
            )
          ) : null}
        </div>
        <div className="muted">Credit only after you confirm the actual total for the {period}. Going over the limit marks the {period} as missed.</div>
      </div>
    );
  }

  if (habit.kind === "quit") {
    const kept = entries.find((e) => e.entryType === "quit_kept");
    const broke = entries.find((e) => e.entryType === "quit_broke");
    controls = broke ? (
      <div className="stack">
        <div className="lapse">Rule broken. Streak reset. Your record stays. Pick your next move.</div>
        {broke.nextAction ? <div className="muted">Next action: {broke.nextAction}</div> : null}
        <Button size="sm" variant="ghost" onClick={() => undo(broke)} disabled={busy}>
          Undo (logged by mistake)
        </Button>
      </div>
    ) : kept ? (
      <div className="row">
        <span className="chip chip-ok">Kept my rule ✓</span>
        <Button size="sm" variant="ghost" onClick={() => undo(kept)} disabled={busy}>
          Undo
        </Button>
      </div>
    ) : (
      <div className="stack">
        <div className="row">
          <Button variant="primary" disabled={busy} onClick={() => send("quit_kept")}>
            Kept my rule
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => setCloseTotal((v) => (v === null ? "broke" : null))}>
            Broke my rule
          </Button>
        </div>
        {closeTotal === "broke" ? (
          <div className="stack">
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened? (optional)" aria-label="What happened (optional)" />
            <input className="input" value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder="What will you change before the next high-risk moment? (optional)" aria-label="Next action (optional)" />
            <div className="row">
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  send("quit_broke", null, { note: note.trim() || null, nextAction: nextAction.trim() || null });
                  setCloseTotal(null);
                  setNote("");
                  setNextAction("");
                }}
              >
                Log the break
              </Button>
              <Button variant="ghost" onClick={() => setCloseTotal(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="checkin">
      <div className="row-between">
        {status}
        <span className={`badge state-badge-${current.state}`}>{STATE_LABEL[current.state]}</span>
      </div>
      <div style={{ marginTop: 10 }}>{controls}</div>
      {failure ? (
        <Banner tone="warn">
          Not synced: {failure}
          <Button size="sm" onClick={retry}>
            Retry
          </Button>
        </Banner>
      ) : null}
      {remove.isError ? <Banner tone="warn">Couldn't undo: {describeError(remove.error)}</Banner> : null}
    </div>
  );
}
