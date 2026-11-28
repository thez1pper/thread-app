import type { CheckinDto } from "@thread/core";
import { useState } from "react";
import { useReflectCheckin } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button, Chip, InputField, FlexRow } from "../../design/components";
import { LAPSE_COPY, LAPSE_QUESTION } from "./copy";

/**
 * Shown right after a lapse was logged: the fixed statement, then exactly one question.
 * Answering is optional; the record already exists.
 */
export function AfterLapse({ entry, alternatives, onUndo }: { entry: CheckinDto; alternatives: string[]; onUndo?: () => void }) {
  const reflect = useReflectCheckin();
  const [answer, setAnswer] = useState("");
  const [skipped, setSkipped] = useState(false);
  const answered = entry.nextAction !== null && entry.nextAction !== "";

  return (
    <div className="after-lapse" role="status">
      <p className="lapse">{LAPSE_COPY}</p>
      {answered ? (
        <p className="muted body" style={{ margin: "var(--sp-4) 0 0" }}>
          Next move: <span className="text">{entry.nextAction}</span>
        </p>
      ) : skipped ? null : (
        <div className="stack" style={{ marginTop: "var(--sp-12)" }}>
          <label htmlFor={`q-${entry.id}`} className="question">
            {LAPSE_QUESTION}
          </label>
          <InputField id={`q-${entry.id}`} className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="One concrete change (optional)" />
          {alternatives.length > 0 ? (
            <FlexRow className="row wrap">
              {alternatives.map((a) => (
                <Chip key={a} onClick={() => setAnswer(a)}>
                  {a}
                </Chip>
              ))}
            </FlexRow>
          ) : null}
          {reflect.isError ? <Banner tone="warn">Not saved: {describeError(reflect.error)}</Banner> : null}
          <FlexRow className="row wrap">
            <Button size="dense" variant="primary" disabled={reflect.isPending} disabledReason={answer.trim() === "" ? "Write or pick one change, or skip." : null} onClick={() => reflect.mutate({ id: entry.id, patch: { nextAction: answer.trim() } })}>
              Save
            </Button>
            <Button size="dense" variant="ghost" onClick={() => setSkipped(true)}>
              Skip for now
            </Button>
          </FlexRow>
        </div>
      )}
      {onUndo ? (
        <Button size="dense" variant="ghost" onClick={onUndo} style={{ marginTop: "var(--sp-8)" }}>
          Undo (logged by mistake)
        </Button>
      ) : null}
    </div>
  );
}
