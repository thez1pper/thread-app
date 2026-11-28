import { addDays, type CheckinDto, type HabitDetailDto } from "@thread/core";
import { useState } from "react";
import { newClientEntryId, useCheckin } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button, FlexRow } from "../../design/components";
import { ENTRY_LABEL } from "./format";

export type BackfillHabit = Pick<HabitDetailDto, "id" | "kind" | "rule" | "today" | "entries">;

/**
 * Log a day you forgot. The server marks entries for a closed period as late entries; the mark stays,
 * the entry counts. This is the honest alternative to "check in today, then correct the date".
 */
export function Backfill({ habit, startDate }: { habit: BackfillHabit; startDate?: string }) {
  const checkin = useCheckin();
  const latest = addDays(habit.today, -1);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(latest);
  const [amount, setAmount] = useState("");
  const existing = habit.entries.filter((e) => e.localDate === date);
  const busy = checkin.isPending;
  const rule = habit.rule;

  const send = (entryType: CheckinDto["entryType"], value: number | null = null) =>
    checkin.mutate({ clientEntryId: newClientEntryId(), habitId: habit.id, entryType, localDate: date, value }, { onSuccess: () => setAmount("") });
  const num = Number(amount);
  const amountOk = amount.trim() !== "" && Number.isFinite(num);
  const amountReason = amountOk ? null : "Enter the amount first.";

  // A habit that started today has no past day to log yet.
  if (startDate !== undefined && startDate > latest) return null;
  if (!open) {
    return (
      <Button variant="ghost" size="dense" onClick={() => setOpen(true)} style={{ marginTop: "var(--sp-8)" }}>
        Log a past day
      </Button>
    );
  }

  let controls: React.ReactNode = null;
  if (habit.kind === "build" && rule?.kind === "build") {
    if (rule.measure.type === "boolean") {
      controls = (
        <FlexRow className="row wrap">
          <Button size="dense" variant="primary" disabled={busy} onClick={() => send("build_done")}>
            Done that day
          </Button>
          <Button size="dense" disabled={busy} onClick={() => send("build_skip")}>
            Not that day
          </Button>
        </FlexRow>
      );
    } else {
      const unit = rule.measure.type === "duration" ? "min" : rule.measure.unit;
      controls = (
        <FlexRow className="row wrap">
          <input className="input input-sm" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={unit} aria-label={`Amount in ${unit}`} />
          <Button size="dense" variant="primary" disabled={busy} disabledReason={amountReason} onClick={() => send("build_done", num)}>
            Log {unit}
          </Button>
          <Button size="dense" disabled={busy} onClick={() => send("build_skip")}>
            Not that day
          </Button>
        </FlexRow>
      );
    }
  }
  if (habit.kind === "reduce" && rule?.kind === "reduce") {
    const unit = rule.limit.measure === "duration" ? "min" : "count";
    controls = (
      <FlexRow className="row wrap">
        <input className="input input-sm" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={unit} aria-label={`Total in ${unit}`} />
        <Button size="dense" variant="primary" disabled={busy} disabledReason={amountReason} onClick={() => send("reduce_close", num)}>
          Confirm total for that {rule.period}
        </Button>
        <Button size="dense" disabled={busy || !amountOk} onClick={() => send("reduce_event", num)}>
          + Event
        </Button>
      </FlexRow>
    );
  }
  if (habit.kind === "quit") {
    controls = (
      <FlexRow className="row wrap">
        <Button size="dense" variant="primary" disabled={busy} onClick={() => send("quit_kept")}>
          Kept my rule
        </Button>
        <Button size="dense" variant="danger" disabled={busy} onClick={() => send("quit_broke")}>
          Broke my rule
        </Button>
      </FlexRow>
    );
  }

  return (
    <div className="backfill" data-testid="backfill">
      <FlexRow className="row-between" style={{ marginBottom: "var(--sp-8)" }}>
        <label className="row muted body" style={{ gap: "var(--sp-8)" }}>
          Day
          <input type="date" className="input input-date" value={date} min={startDate} max={latest} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Past day" />
        </label>
        <Button size="dense" variant="ghost" onClick={() => setOpen(false)}>
          Close
        </Button>
      </FlexRow>
      {existing.length > 0 ? (
        <p className="muted body" style={{ margin: "0 0 var(--sp-8)" }}>
          Already logged for that day: {existing.map((e) => `${ENTRY_LABEL[e.entryType]}${e.value !== null ? ` ${e.value}` : ""}`).join(", ")}
        </p>
      ) : null}
      {controls}
      {checkin.isError ? <Banner tone="warn">Not saved: {describeError(checkin.error)}</Banner> : null}
      {checkin.isSuccess ? <p className="muted body">Saved as a late entry – it counts, and the mark stays in your record.</p> : null}
      <p className="muted" style={{ margin: "var(--sp-8) 0 0" }}>
        Only what actually happened. An unlogged day stays “not logged”; it never turns into a success by itself.
      </p>
    </div>
  );
}
