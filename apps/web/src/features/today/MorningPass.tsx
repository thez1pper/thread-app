import type { HabitDto, TodayDto } from "@thread/core";
import { useState } from "react";
import { describeError } from "../../api/hooks";
import { useCreateBlock, useSetHardHabit, useSetMain, useTasks } from "../../api/planner";
import { Actions, Banner, Button, Card, Chip, Field, FlexRow, InputField, SelectField } from "../../design/components";
import { DURATIONS, formatMinute, timeToMinute } from "../plan/format";

const KEY = "thread.morningPass";

type Memo = { date: string; state: "done" | "skipped" };

function readMemo(): Memo | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Memo) : null;
  } catch {
    return null;
  }
}

/** Device-local only: whether the pass was finished or skipped today. Nothing about it reaches the record (D73). */
export function morningPassState(date: string): Memo["state"] | null {
  const memo = readMemo();
  return memo && memo.date === date ? memo.state : null;
}

function writeMemo(memo: Memo): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(memo));
  } catch {
    /* private mode: the pass simply shows again next time */
  }
}

/** Next quarter hour after now, as "HH:MM". */
function nextQuarter(nowMinute: number): string {
  const m = Math.min(23 * 60 + 45, Math.ceil((nowMinute % 1440) / 15) * 15);
  return formatMinute(m);
}

/**
 * Morning pass (Phase B1): three questions, each skippable, sixty seconds at most.
 * 1 What matters most today? → Main Commitment · 2 When will you do it? → a block · 3 Which rule will be hard today? → a flag.
 * "Skip today" hides the pass for this day on this device and leaves no trace in the record.
 */
export function MorningPass({ data, pending, onFinished }: { data: TodayDto; pending: HabitDto[]; onFinished: () => void }) {
  const [step, setStep] = useState<1 | 2 | 3>(data.mainCommitment ? 2 : 1);
  const finish = (state: Memo["state"]) => {
    writeMemo({ date: data.date, state });
    onFinished();
  };
  return (
    <Card level="hero" data-testid="morning-pass">
      <FlexRow className="row-between" style={{ marginBottom: "var(--sp-8)" }}>
        <div>
          <div className="row-meta">Morning pass · step {step} of 3</div>
          <h2 className="card-title">{step === 1 ? "What matters most today?" : step === 2 ? "When will you do it?" : "Which rule will be hard today?"}</h2>
        </div>
        <Button size="dense" variant="ghost" onClick={() => finish("skipped")}>
          Skip today
        </Button>
      </FlexRow>
      {step === 1 ? <StepCommitment data={data} onNext={() => setStep(2)} /> : null}
      {step === 2 ? <StepBlock data={data} onNext={() => setStep(3)} /> : null}
      {step === 3 ? <StepHardHabit data={data} pending={pending} onDone={() => finish("done")} /> : null}
    </Card>
  );
}

function StepCommitment({ data, onNext }: { data: TodayDto; onNext: () => void }) {
  const setMain = useSetMain();
  const tasks = useTasks({ status: "open" });
  const [text, setText] = useState("");
  const [taskId, setTaskId] = useState("");
  const open = tasks.data ?? [];
  const reason = taskId ? null : text.trim() === "" ? "Write one line or pick a task." : null;
  const submit = () => {
    const main = taskId ? { taskId } : { text: text.trim() };
    setMain.mutate({ date: data.date, main }, { onSuccess: onNext });
  };
  return (
    <div className="stack">
      <InputField className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="One thing I want to move forward today" aria-label="Main commitment" disabled={Boolean(taskId)} />
      {open.length > 0 ? (
        <SelectField className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label="Or pick a task">
          <option value="">— or pick a task —</option>
          {open.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </SelectField>
      ) : null}
      {setMain.isError ? <Banner tone="warn">{describeError(setMain.error)}</Banner> : null}
      <Actions>
        <Button variant="ghost" onClick={onNext}>
          Skip
        </Button>
        <Button variant="primary" disabled={setMain.isPending} disabledReason={reason} onClick={submit}>
          Set as today's commitment
        </Button>
      </Actions>
    </div>
  );
}

function StepBlock({ data, onNext }: { data: TodayDto; onNext: () => void }) {
  const create = useCreateBlock();
  const [time, setTime] = useState(nextQuarter(data.nowMinute + 15));
  const [duration, setDuration] = useState(30);
  const main = data.mainCommitment;
  const title = main?.title ?? "Main commitment";
  const start = timeToMinute(time);
  const submit = () => {
    if (start === null) return;
    create.mutate({ localDate: data.date, startMinute: start, durationMin: duration, title: title.slice(0, 120), taskId: main?.mainTaskId ?? null, habitId: null, note: null }, { onSuccess: onNext });
  };
  return (
    <div className="stack">
      <p className="muted body" style={{ margin: 0 }}>
        {main ? `A block for “${main.title}”. It reserves the time; it records nothing by itself.` : "No main commitment yet – you can still reserve time for the most important thing."}
      </p>
      <div className="grid2">
        <Field label="Start" htmlFor="mp-time">
          <InputField id="mp-time" className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label="Duration" htmlFor="mp-dur">
          <SelectField id="mp-dur" className="select" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d} min
              </option>
            ))}
          </SelectField>
        </Field>
      </div>
      {create.isError ? <Banner tone="warn">{describeError(create.error)}</Banner> : null}
      <Actions>
        <Button variant="ghost" onClick={onNext}>
          Skip
        </Button>
        <Button variant="primary" disabled={create.isPending} disabledReason={start === null ? "Pick a start time." : null} onClick={submit}>
          Add the block
        </Button>
      </Actions>
    </div>
  );
}

function StepHardHabit({ data, pending, onDone }: { data: TodayDto; pending: HabitDto[]; onDone: () => void }) {
  const setHard = useSetHardHabit();
  const [choice, setChoice] = useState<string | null>(data.hardHabitId);
  const submit = () => {
    if (choice === data.hardHabitId) {
      onDone();
      return;
    }
    setHard.mutate({ date: data.date, habitId: choice }, { onSuccess: onDone });
  };
  return (
    <div className="stack">
      {pending.length === 0 ? (
        <p className="muted body" style={{ margin: 0 }}>
          Nothing is due today.
        </p>
      ) : (
        <FlexRow className="row wrap" role="group" aria-label="Hard today">
          {pending.map((h) => (
            <Chip key={h.id} tone={choice === h.id ? "active" : "neutral"} aria-pressed={choice === h.id} onClick={() => setChoice(choice === h.id ? null : h.id)}>
              {h.name}
            </Chip>
          ))}
        </FlexRow>
      )}
      <p className="muted" style={{ margin: 0 }}>
        A flag for your own attention, nothing more. It does not change how the day is recorded.
      </p>
      {setHard.isError ? <Banner tone="warn">{describeError(setHard.error)}</Banner> : null}
      <Actions>
        <Button variant="ghost" onClick={onDone}>
          Skip
        </Button>
        <Button variant="primary" disabled={setHard.isPending} onClick={submit}>
          {choice ? "Flag it and start the day" : "Start the day"}
        </Button>
      </Actions>
    </div>
  );
}
