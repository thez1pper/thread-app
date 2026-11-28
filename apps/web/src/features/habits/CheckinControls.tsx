import type { CheckinDto, EntryType, HabitDto } from "@thread/core";
import { useState } from "react";
import { newClientEntryId, useCheckin, useDeleteCheckin, type CheckinInput } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button, Chip, StatePill, FlexRow } from "../../design/components";
import { AfterLapse } from "./AfterLapse";
import { formatDate, progressText, STATE_LABEL } from "./format";

/** Check-in controls for the habit's current period. The client id is fixed per action so retries stay idempotent. */
export function CheckinControls({ habit, entries, compact = false, emphasis = "primary" }: { habit: HabitDto; entries: CheckinDto[]; compact?: boolean; emphasis?: "primary" | "secondary" }) {
  const checkin = useCheckin();
  // Today allows exactly one primary control on the page; every other row renders its main action as a secondary button.
  const mainVariant = emphasis === "primary" ? "primary" : "secondary";
  const remove = useDeleteCheckin();
  const [pending, setPending] = useState<CheckinInput | null>(null);
  const [custom, setCustom] = useState("");
  const [closeTotal, setCloseTotal] = useState<string | null>(null);

  const current = habit.current;
  if (!current) return <div className="muted body">{habit.pausedUntil ? `Paused until ${formatDate(habit.pausedUntil, { month: "short", day: "numeric" })} – nothing to check in.` : "Not scheduled today."}</div>;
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
  const size = compact ? "dense" : "md";

  let controls: React.ReactNode = null;

  if (habit.kind === "build" && rule?.kind === "build") {
    const measure = rule.measure;
    const done = entries.filter((e) => e.entryType === "build_done");
    const skipped = entries.some((e) => e.entryType === "build_skip");
    if (measure.type === "boolean") {
      controls =
        done.length > 0 ? (
          <FlexRow className="row wrap">
            <Chip tone="ok">Done ✓</Chip>
            <Button size="dense" variant="ghost" onClick={() => undo(done[done.length - 1]!)} disabled={busy}>
              Undo
            </Button>
          </FlexRow>
        ) : skipped ? (
          <FlexRow className="row wrap">
            <Chip tone="bad">Not today</Chip>
            <Button size="dense" variant="ghost" onClick={() => undo(entries.find((e) => e.entryType === "build_skip")!)} disabled={busy}>
              Undo
            </Button>
          </FlexRow>
        ) : (
          <FlexRow className="row wrap">
            <Button size={size} variant={mainVariant} onClick={() => send("build_done")} disabled={busy}>
              Done today
            </Button>
            <Button size={size} variant="ghost" onClick={() => send("build_skip")} disabled={busy}>
              Not today
            </Button>
          </FlexRow>
        );
    } else {
      const unit = measure.type === "duration" ? "min" : measure.unit;
      const minimum = measure.minimum ?? measure.target;
      const quick = [...new Set([minimum, measure.target])];
      const amountOk = custom.trim() !== "" && Number.isFinite(Number(custom));
      controls = (
        <div className="stack">
          <FlexRow className="row wrap">
            {quick.map((q) => (
              <Chip key={q} disabled={busy} onClick={() => send("build_done", q)}>
                +{q} {unit}
              </Chip>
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
              size="dense"
              variant={mainVariant}
              disabled={busy || !amountOk}
              onClick={() => {
                send("build_done", Number(custom));
                setCustom("");
              }}
            >
              Log
            </Button>
            {current.state === "pending" && !skipped ? (
              <Button size="dense" variant="ghost" disabled={busy} onClick={() => send("build_skip")}>
                Not today
              </Button>
            ) : null}
          </FlexRow>
          {done.length > 0 ? (
            <FlexRow className="row wrap muted body">
              Logged today: {done.map((e) => `${e.value ?? 0} ${unit}`).join(" + ")}
              <Button size="dense" variant="ghost" onClick={() => undo(done[done.length - 1]!)} disabled={busy}>
                Undo last
              </Button>
            </FlexRow>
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
    const amountOk = custom.trim() !== "" && Number.isFinite(Number(custom));
    controls = (
      <div className="stack">
        <div className="progress" aria-hidden="true">
          <i style={{ width: `${Math.min(100, ((pr?.eventsTotal ?? 0) / rule.limit.max) * 100)}%` }} className={pr?.over ? "over" : ""} />
        </div>
        <FlexRow className="row wrap">
          <input className="input input-sm" inputMode="decimal" placeholder={unit || "count"} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Amount" />
          <Button
            size="dense"
            disabled={busy || !amountOk}
            onClick={() => {
              send("reduce_event", Number(custom));
              setCustom("");
            }}
          >
            + Event
          </Button>
          {rule.limit.measure === "count" ? (
            <Button size="dense" disabled={busy} onClick={() => send("reduce_event", 1)}>
              +1
            </Button>
          ) : null}
          {!closed && !pr?.over ? (
            closeTotal === null ? (
              <Button size="dense" variant={mainVariant} disabled={busy} onClick={() => setCloseTotal(String(pr?.eventsTotal ?? 0))}>
                Close the {period}
              </Button>
            ) : (
              <span className="row wrap">
                <input className="input input-sm" inputMode="decimal" value={closeTotal} onChange={(e) => setCloseTotal(e.target.value)} aria-label={`Actual total in ${unit || "count"}`} />
                <Button
                  size="dense"
                  variant={mainVariant}
                  disabled={busy || !Number.isFinite(Number(closeTotal))}
                  onClick={() => {
                    send("reduce_close", Number(closeTotal));
                    setCloseTotal(null);
                  }}
                >
                  Confirm total
                </Button>
                <Button size="dense" variant="ghost" onClick={() => setCloseTotal(null)}>
                  Cancel
                </Button>
              </span>
            )
          ) : null}
        </FlexRow>
        <div className="muted">Counts as met only after you confirm a total at or below the limit for the {period}. Going over the limit marks the {period} as missed.</div>
      </div>
    );
  }

  if (habit.kind === "quit") {
    const kept = entries.find((e) => e.entryType === "quit_kept");
    const broke = entries.find((e) => e.entryType === "quit_broke");
    // Two honest check-ins. A break is logged with one tap; the one question follows, never as a precondition.
    controls = broke ? (
      <AfterLapse entry={broke} alternatives={habit.alternatives} onUndo={() => undo(broke)} />
    ) : kept ? (
      <FlexRow className="row wrap">
        <Chip tone="ok">Kept my rule ✓</Chip>
        <Button size="dense" variant="ghost" onClick={() => undo(kept)} disabled={busy}>
          Undo
        </Button>
      </FlexRow>
    ) : (
      <FlexRow className="row wrap">
        <Button size={size} variant={mainVariant} disabled={busy} onClick={() => send("quit_kept")}>
          Kept my rule
        </Button>
        <Button size={size} variant="danger" disabled={busy} onClick={() => send("quit_broke")}>
          Broke my rule
        </Button>
      </FlexRow>
    );
  }

  return (
    <div className={`checkin${compact ? " compact" : ""}`}>
      {compact ? null : (
        <FlexRow className="row-between">
          {status}
          <StatePill state={current.state}>{STATE_LABEL[current.state]}</StatePill>
        </FlexRow>
      )}
      <div style={{ marginTop: compact ? 0 : "var(--sp-12)" }}>{controls}</div>
      {failure ? (
        <Banner tone="warn">
          Not synced: {failure}
          <Button size="dense" onClick={retry}>
            Retry
          </Button>
        </Banner>
      ) : null}
      {remove.isError ? <Banner tone="warn">Couldn't undo: {describeError(remove.error)}</Banner> : null}
    </div>
  );
}
