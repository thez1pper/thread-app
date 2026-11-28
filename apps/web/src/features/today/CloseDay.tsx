import { addDays, type TaskDto, type TodayDto, type TodayItemDto } from "@thread/core";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { describeError, queryKeys, useSaveNote, type SaveNoteInput } from "../../api/hooks";
import { useDayAction, useOpenDayNote, useSetMain, useUpdateTask } from "../../api/planner";
import { Actions, Banner, Button, Row, FlexRow, InputField } from "../../design/components";
import { CheckinControls } from "../habits/CheckinControls";
import { formatDate } from "../habits/format";

/**
 * "Close the day" (Phase B2): four steps, each optional, then an explicit end state.
 * 1 open habits – check in or knowingly leave them not logged · 2 open tasks – tomorrow or drop · 3 tomorrow's
 * main commitment · 4 one sentence in the journal. Nothing in here is logged for you; "leave not logged" writes nothing.
 */
export function CloseDay({ data, pending, onCancel }: { data: TodayDto; pending: TodayItemDto[]; onCancel: () => void }) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const close = useDayAction();
  const finish = () => close.mutate({ date: data.date, action: "close" });
  return (
    <div className="close-day" data-testid="close-day">
      <FlexRow className="row-between" style={{ marginBottom: "var(--sp-8)" }}>
        <div className="row-meta">Close the day · step {step} of 4</div>
        <Button size="dense" variant="ghost" onClick={onCancel}>
          Not now
        </Button>
      </FlexRow>
      {step === 1 ? <StepHabits pending={pending} onNext={() => setStep(2)} /> : null}
      {step === 2 ? <StepTasks data={data} onNext={() => setStep(3)} /> : null}
      {step === 3 ? <StepTomorrow data={data} onNext={() => setStep(4)} /> : null}
      {step === 4 ? <StepJournal data={data} onFinish={finish} busy={close.isPending} /> : null}
      {close.isError ? <Banner tone="warn">{describeError(close.error)}</Banner> : null}
    </div>
  );
}

function StepHabits({ pending, onNext }: { pending: TodayItemDto[]; onNext: () => void }) {
  return (
    <div className="stack">
      <h3 className="card-title">Open check-ins</h3>
      {pending.length === 0 ? (
        <p className="muted body" style={{ margin: 0 }}>
          Every habit due today has a check-in.
        </p>
      ) : (
        <>
          <p className="muted body" style={{ margin: 0 }}>
            Record what happened. What you leave open stays “not logged” – nothing is filled in.
          </p>
          <ul className="rows">
            {pending.map((item) => (
              <Row as="li" key={item.habit.id} kind="action" trailing={<CheckinControls habit={item.habit} entries={item.entries} compact emphasis="secondary" />}>
                <div className="row-title">{item.habit.name}</div>
              </Row>
            ))}
          </ul>
        </>
      )}
      <Actions>
        <Button variant="primary" onClick={onNext}>
          {pending.length === 0 ? "Next" : "Leave the rest not logged"}
        </Button>
      </Actions>
    </div>
  );
}

function StepTasks({ data, onNext }: { data: TodayDto; onNext: () => void }) {
  const update = useUpdateTask();
  const tomorrow = addDays(data.date, 1);
  const [handled, setHandled] = useState<Set<string>>(new Set());
  const left = data.dueTasks.filter((t) => !handled.has(t.id));
  const act = (t: TaskDto, patch: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ id: t.id, patch }, { onSuccess: () => setHandled((s) => new Set([...s, t.id])) });
  return (
    <div className="stack">
      <h3 className="card-title">Open tasks</h3>
      {left.length === 0 ? (
        <p className="muted body" style={{ margin: 0 }}>
          No task is due today or overdue.
        </p>
      ) : (
        <ul className="rows">
          {left.map((t) => (
            <Row
              as="li"
              key={t.id}
              kind="action"
              trailing={
                <>
                  <Button size="dense" disabled={update.isPending} onClick={() => act(t, { dueDate: tomorrow })}>
                    Tomorrow
                  </Button>
                  <Button size="dense" variant="ghost" disabled={update.isPending} onClick={() => act(t, { status: "dropped" })}>
                    Drop
                  </Button>
                </>
              }
            >
              <div className="row-title">{t.title}</div>
              <div className="row-meta">{t.dueDate && t.dueDate < data.date ? `overdue since ${formatDate(t.dueDate, { month: "short", day: "numeric" })}` : "due today"}</div>
            </Row>
          ))}
        </ul>
      )}
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      <Actions>
        <Button variant="primary" onClick={onNext}>
          {left.length === 0 ? "Next" : "Keep the rest as they are"}
        </Button>
      </Actions>
    </div>
  );
}

function StepTomorrow({ data, onNext }: { data: TodayDto; onNext: () => void }) {
  const setMain = useSetMain();
  const tomorrow = addDays(data.date, 1);
  const [text, setText] = useState("");
  return (
    <div className="stack">
      <h3 className="card-title">Tomorrow's main commitment</h3>
      <InputField className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="One thing for tomorrow (optional)" aria-label="Tomorrow's main commitment" />
      {setMain.isError ? <Banner tone="warn">{describeError(setMain.error)}</Banner> : null}
      <Actions>
        <Button variant="ghost" onClick={onNext}>
          Skip
        </Button>
        <Button variant="primary" disabled={setMain.isPending} disabledReason={text.trim() === "" ? "Write one line, or skip." : null} onClick={() => setMain.mutate({ date: tomorrow, main: { text: text.trim() } }, { onSuccess: onNext })}>
          Set for {formatDate(tomorrow, { weekday: "long" })}
        </Button>
      </Actions>
    </div>
  );
}

function StepJournal({ data, onFinish, busy }: { data: TodayDto; onFinish: () => void; busy: boolean }) {
  const open = useOpenDayNote();
  const save = useSaveNote();
  const qc = useQueryClient();
  const [line, setLine] = useState("");
  const [error, setError] = useState<string | null>(null);
  const append = async () => {
    setError(null);
    try {
      const note = await open.mutateAsync(data.date);
      const body = note.body.trim() ? `${note.body.replace(/\s+$/, "")}\n${line.trim()}` : line.trim();
      const input: SaveNoteInput = { id: note.id, body, ifMatch: note.revision };
      const saved = await save.mutateAsync(input);
      qc.setQueryData(queryKeys.note(saved.id), saved);
      onFinish();
    } catch (e) {
      setError(describeError(e));
    }
  };
  const pending = open.isPending || save.isPending || busy;
  return (
    <div className="stack">
      <h3 className="card-title">One sentence for the journal</h3>
      <InputField className="input" value={line} onChange={(e) => setLine(e.target.value)} placeholder="What happened today? (optional)" aria-label="Journal sentence" />
      {error ? <Banner tone="warn">{error}</Banner> : null}
      <Actions>
        <Button variant="ghost" disabled={pending} onClick={onFinish}>
          Close without a note
        </Button>
        <Button variant="primary" disabled={pending} disabledReason={line.trim() === "" ? "Write a sentence, or close without one." : null} onClick={() => void append()}>
          Save and close the day
        </Button>
      </Actions>
    </div>
  );
}
