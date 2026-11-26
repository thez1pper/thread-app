import type { CheckinDto } from "@thread/core";
import { useState } from "react";
import { useReflectCheckin } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button } from "../../design/components";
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
        <p className="muted" style={{ margin: "4px 0 0" }}>
          Next move: <span className="text">{entry.nextAction}</span>
        </p>
      ) : skipped ? null : (
        <div className="stack" style={{ marginTop: 10 }}>
          <label htmlFor={`q-${entry.id}`} className="question">
            {LAPSE_QUESTION}
          </label>
          <input id={`q-${entry.id}`} className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="One concrete change (optional)" />
          {alternatives.length > 0 ? (
            <div className="row wrap">
              {alternatives.map((a) => (
                <button key={a} type="button" className="chip chip-btn" onClick={() => setAnswer(a)}>
                  {a}
                </button>
              ))}
            </div>
          ) : null}
          {reflect.isError ? <Banner tone="warn">Not saved: {describeError(reflect.error)}</Banner> : null}
          <div className="row">
            <Button
              size="sm"
              variant="primary"
              disabled={reflect.isPending || answer.trim() === ""}
              onClick={() => reflect.mutate({ id: entry.id, patch: { nextAction: answer.trim() } })}
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSkipped(true)}>
              Skip for now
            </Button>
          </div>
        </div>
      )}
      {onUndo ? (
        <Button size="sm" variant="ghost" onClick={onUndo} style={{ marginTop: 6 }}>
          Undo (logged by mistake)
        </Button>
      ) : null}
    </div>
  );
}
