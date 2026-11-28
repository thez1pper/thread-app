import type { HabitDetailDto, ResetSessionDto } from "@thread/core";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { newClientEntryId, useDeleteUrge, useLogUrge, useStartReset, useUpdateHabit } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Actions, Banner, Button, Card, Field, Row, FlexRow, InputField } from "../../design/components";
import { DEFAULT_ALTERNATIVES, URGE_NOTE } from "./copy";
import { formatDate } from "./format";
import { ResetSheet } from "./ResetSheet";

/** Detail-page block for quit habits: "Need a reset?", urge log, reset-plan setup (reason + alternatives). */
export function ResetPanel({ habit }: { habit: HabitDetailDto }) {
  const start = useStartReset();
  const logUrge = useLogUrge();
  const removeUrge = useDeleteUrge();
  const update = useUpdateHabit();
  const [params, setParams] = useSearchParams();
  // Today's "Need a reset?" on a masked habit lands here with ?reset=1 and opens the plan straight away.
  const wantsOpen = params.get("reset") === "1";
  const autoOpened = useRef(false);
  const [sheet, setSheet] = useState<ResetSessionDto | null>(() => (wantsOpen ? habit.activeReset : null));
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState(habit.reason ?? "");
  const [alts, setAlts] = useState<string[]>([...habit.alternatives, "", "", ""].slice(0, 3));
  const [urgeNote, setUrgeNote] = useState("");

  const openReset = () => {
    if (habit.activeReset) {
      setSheet(habit.activeReset);
      return;
    }
    start.mutate({ habitId: habit.id }, { onSuccess: (res) => setSheet(res.session) });
  };

  useEffect(() => {
    if (!wantsOpen || autoOpened.current) return;
    autoOpened.current = true;
    setParams({}, { replace: true });
    if (!habit.activeReset) start.mutate({ habitId: habit.id }, { onSuccess: (res) => setSheet(res.session) });
  }, [wantsOpen, habit.activeReset, habit.id, start, setParams]);

  const saveSetup = () => {
    update.mutate(
      { id: habit.id, patch: { reason: reason.trim() || null, alternatives: alts.map((a) => a.trim()).filter(Boolean) } },
      { onSuccess: () => setEditing(false) },
    );
  };

  return (
    <>
      <Card className="reset-card">
        <Button block onClick={openReset} disabled={start.isPending}>
          {habit.activeReset ? "Continue the reset plan" : "Need a reset?"}
        </Button>
        <FlexRow className="row wrap" style={{ marginTop: "var(--sp-8)" }}>
          <input className="input input-fill" value={urgeNote} onChange={(e) => setUrgeNote(e.target.value)} placeholder="Where were you? (optional)" aria-label="Urge note (optional)" />
          <Button
            disabled={logUrge.isPending}
            onClick={() => {
              logUrge.mutate({ clientEntryId: newClientEntryId(), habitId: habit.id, localDate: habit.today, note: urgeNote.trim() || null });
              setUrgeNote("");
            }}
          >
            Urge passed – log it
          </Button>
        </FlexRow>
        <p className="muted" style={{ margin: "var(--sp-8) 0 0" }}>
          {URGE_NOTE}
        </p>
        {start.isError ? <Banner tone="warn">{describeError(start.error)}</Banner> : null}
        {logUrge.isError ? <Banner tone="warn">Urge not saved: {describeError(logUrge.error)}</Banner> : null}
      </Card>

      <div className="section">
        <span>Urges</span>
        <span>
          {habit.urgeCounts.last7} in 7 days · {habit.urgeCounts.last30} in 30 days
        </span>
      </div>
      <Card>
        {habit.urges.length === 0 ? (
          <p className="muted body" style={{ margin: 0 }}>
            No urges logged. Logging one is a data point, not a judgement.
          </p>
        ) : (
          <ul className="rows">
            {[...habit.urges].reverse().map((u) => (
              <Row
                as="li"
                key={u.id}
                kind="history"
                trailing={
                  <Button size="dense" variant="ghost" disabled={removeUrge.isPending} onClick={() => removeUrge.mutate(u.id)}>
                    Delete
                  </Button>
                }
              >
                <span className="when">{formatDate(u.localDate, { weekday: "short", month: "short", day: "numeric" })}</span> urge passed
                {u.viaReset ? <span className="tag">via reset plan</span> : null}
                {u.note ? <span className="muted body"> · “{u.note}”</span> : null}
              </Row>
            ))}
          </ul>
        )}
      </Card>

      <div className="section">
        <span>Reset plan</span>
        <Button size="dense" variant="ghost" onClick={() => setEditing((v) => !v)}>
          {editing ? "Close" : "Edit"}
        </Button>
      </div>
      <Card>
        {editing ? (
          <>
            <Field label="Why I chose this rule" htmlFor="reason-edit" hint="Shown at the top of the reset plan">
              <textarea id="reason-edit" className="textarea short" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <div className="field">
              <label>Things I can do instead (up to three)</label>
              {alts.map((a, i) => (
                <InputField key={i} className="input" value={a} onChange={(e) => setAlts((l) => l.map((x, idx) => (idx === i ? e.target.value : x)))} placeholder={DEFAULT_ALTERNATIVES[i]} aria-label={`Alternative ${i + 1}`} />
              ))}
            </div>
            {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
            <Actions>
              <Button variant="primary" onClick={saveSetup} disabled={update.isPending}>
                Save
              </Button>
            </Actions>
          </>
        ) : (
          <>
            <div className="lbl">Reason</div>
            <p className="quote" style={{ marginTop: 2 }}>
              {habit.reason?.trim() ? `“${habit.reason}”` : <span className="muted body">Not set yet.</span>}
            </p>
            <div className="lbl">Pre-chosen actions</div>
            {habit.alternatives.length > 0 ? (
              <ol className="alts-list">
                {habit.alternatives.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ol>
            ) : (
              <p className="muted body" style={{ margin: 0 }}>
                None set – the reset plan falls back to sensible defaults.
              </p>
            )}
          </>
        )}
      </Card>

      {sheet ? <ResetSheet habit={habit} session={sheet} onClose={() => setSheet(null)} /> : null}
    </>
  );
}
