import { addDays, rateText, type ChangeKind, type HabitWeekSummaryDto, type ReviewDto } from "@thread/core";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useHabits } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { useCreateBlock, useCreateTask, useSetMain, useWeek } from "../../api/planner";
import { useReview, useSaveReview } from "../../api/review";
import { Actions, Badge, Banner, Button, ButtonLink, Card, EmptyState, Field, PageHead, SegmentedControl, Stat, FlexRow, InputField, SelectField } from "../../design/components";
import { formatDate, KIND_LABEL } from "../habits/format";
import { DURATIONS, timeToMinute } from "../plan/format";
import { Patterns } from "../habits/Patterns";
import { StripWeek } from "./Charts";

const STEPS = ["Numbers", "Last week's change", "One obstacle", "One change", "Next week"] as const;

export function ReviewPage() {
  const [params, setParams] = useSearchParams();
  const week = params.get("week");
  const [includePrivate, setIncludePrivate] = useState(false);
  const review = useReview(week, includePrivate);
  const d = review.data;
  const go = (date: string) => setParams({ week: date });

  return (
    <>
      <PageHead
        title="Weekly review"
        sub={d ? `${formatDate(d.weekStart, { month: "long", day: "numeric" })} – ${formatDate(d.weekEnd, { month: "long", day: "numeric" })} · ${d.review?.completedAt ? "week closed" : d.closed ? "closed, not reviewed yet" : "still open"}` : undefined}
        right={
          d ? (
            <>
              <Button size="icon" onClick={() => go(addDays(d.weekStart, -7))} aria-label="Previous week">
                ‹
              </Button>
              <Button size="icon" onClick={() => go(addDays(d.weekStart, 7))} aria-label="Next week" disabled={addDays(d.weekStart, 7) > d.today}>
                ›
              </Button>
            </>
          ) : undefined
        }
      />
      {review.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : review.isError ? (
        <Banner tone="danger">
          {describeError(review.error)}
          <Button size="dense" onClick={() => void review.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : (
        <ReviewSession key={`${d!.weekStart}-${d!.review?.completedAt ?? "open"}`} d={d!} includePrivate={includePrivate} onTogglePrivate={() => setIncludePrivate((v) => !v)} />
      )}
    </>
  );
}

/**
 * The review as a session with a fixed order (Phase B3): numbers → last week's change → one obstacle → one change →
 * sketch next week → "Week closed." A closed week opens on its summary; "Edit this review" walks the steps again.
 */
function ReviewSession({ d, includePrivate, onTogglePrivate }: { d: ReviewDto; includePrivate: boolean; onTogglePrivate: () => void }) {
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [obstacle, setObstacle] = useState(d.review?.obstacle ?? "");
  const [change, setChange] = useState(d.review?.change ?? "");
  const [kind, setKind] = useState<ChangeKind>(d.review?.changeKind ?? "task");
  const [changeRefId, setChangeRefId] = useState<string | null>(d.review?.changeRefId ?? null);
  const closed = Boolean(d.review?.completedAt) && !editing;

  if (closed) {
    return (
      <>
        <Banner tone="info">Week closed. Reviewed {new Date(d.review!.completedAt!).toLocaleDateString("en")}.</Banner>
        <Numbers d={d} includePrivate={includePrivate} onTogglePrivate={onTogglePrivate} />
        <div className="section">
          <span>Obstacle → one change</span>
        </div>
        <Card data-testid="review-summary">
          <p className="muted body" style={{ margin: 0 }}>
            Obstacle: {d.review?.obstacle || "–"}
          </p>
          <p className="quote">One change: {d.review?.change || "–"}</p>
          <Actions align="start">
            <Button variant="ghost" onClick={() => setEditing(true)}>
              Edit this review
            </Button>
          </Actions>
        </Card>
      </>
    );
  }

  return (
    <>
      {!d.closed ? <Banner tone="info">Week still open. Pending periods are not included as met or missed.</Banner> : null}
      <ol className="steps" aria-label={`Step ${step} of ${STEPS.length}: ${STEPS[step - 1]}`}>
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i + 1 === step ? "step" : undefined} className={i + 1 < step ? "done" : ""} title={label} />
        ))}
      </ol>
      <div className="section">
        <span>
          Step {step} of 5 · {STEPS[step - 1]}
        </span>
      </div>

      {step === 1 ? (
        <>
          <Numbers d={d} includePrivate={includePrivate} onTogglePrivate={onTogglePrivate} />
          <Actions>
            <Button variant="primary" onClick={() => setStep(2)}>
              Next: last week's change
            </Button>
          </Actions>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Card data-testid="previous-change">
            {d.previous?.change ? (
              <>
                <p className="quote">“{d.previous.change}”</p>
                {d.previous.obstacle ? <p className="muted body">Obstacle then: {d.previous.obstacle}</p> : null}
                <p className="muted body" style={{ margin: 0 }}>
                  Did it help? The numbers behind you say what happened; the next step asks what got in the way.
                </p>
              </>
            ) : (
              <p className="muted body" style={{ margin: 0 }}>
                No change was recorded for last week.
              </p>
            )}
          </Card>
          <Actions>
            <Button variant="ghost" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button variant="primary" onClick={() => setStep(3)}>
              Next: the obstacle
            </Button>
          </Actions>
        </>
      ) : null}

      {step === 3 ? (
        <Card>
          <Field label="Recurring obstacle" htmlFor="obstacle" hint="What kept getting in the way this week? One thing.">
            <textarea id="obstacle" className="textarea short" value={obstacle} onChange={(e) => setObstacle(e.target.value)} placeholder="Too tired to write in the evening – Friday dropped entirely." />
          </Field>
          <Actions>
            <Button variant="ghost" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button variant="primary" onClick={() => setStep(4)}>
              {obstacle.trim() ? "Next: one change" : "No obstacle this week – next"}
            </Button>
          </Actions>
        </Card>
      ) : null}

      {step === 4 ? <ChangeStep d={d} obstacle={obstacle} change={change} setChange={setChange} kind={kind} setKind={setKind} onBack={() => setStep(3)} onSaved={(refId) => { setChangeRefId(refId); setStep(5); }} /> : null}

      {step === 5 ? <NextWeekStep d={d} obstacle={obstacle} change={change} kind={kind} changeRefId={changeRefId} onBack={() => setStep(4)} /> : null}
    </>
  );
}

function Numbers({ d, includePrivate, onTogglePrivate }: { d: ReviewDto; includePrivate: boolean; onTogglePrivate: () => void }) {
  const closedCount = d.totals.scheduled - d.totals.pending;
  const rate = rateText(d.totals);
  return (
    <div className="columns-2">
      <div className="col">
        <div className="sums" data-testid="totals">
          <Stat value={d.totals.met} label="met" tone="met" />
          <Stat value={d.totals.missed} label="missed" tone="missed" />
          <Stat value={d.totals.notLogged} label="not logged" tone="not_logged" />
          {d.totals.pending > 0 ? <Stat value={d.totals.pending} label="pending" tone="pending" /> : null}
        </div>
        <p className="muted body denominators">
          of {closedCount} closed scheduled period{closedCount === 1 ? "" : "s"}
          {d.totals.pending > 0 ? ` (+ ${d.totals.pending} open)` : ""}
          {d.privateHidden > 0 ? ` · excluding ${d.privateHidden} private habit${d.privateHidden === 1 ? "" : "s"}` : ""}
          {rate ? ` · ${rate}` : ""}
        </p>
        {d.previousTotals ? (
          <p className="muted body denominators" data-testid="previous-totals">
            Last week: {d.previousTotals.met} met · {d.previousTotals.missed} missed · {d.previousTotals.notLogged} not logged – of {d.previousTotals.scheduled - d.previousTotals.pending} closed scheduled period
            {d.previousTotals.scheduled - d.previousTotals.pending === 1 ? "" : "s"}
          </p>
        ) : null}
        <CopySummary d={d} />
        {d.patterns.length > 0 ? (
          <>
            <div className="section">
              <span>Patterns</span>
              <span>sentences, not scores</span>
            </div>
            <Patterns patterns={d.patterns} today={d.today} compact />
          </>
        ) : null}
        <div className="section">
          <span>Plan vs. reality</span>
        </div>
        <Card>
          <div className="kv">
            <span className="lbl">Blocks</span>
            <span>
              Blocks planned {d.blocks.planned}, kept {d.blocks.done}, skipped {d.blocks.skipped}.
            </span>
          </div>
          <div className="kv">
            <span className="lbl">Main commitments</span>
            <span>
              {d.mainCommitments.completed} of {d.mainCommitments.set} completed
            </span>
          </div>
          <div className="kv">
            <span className="lbl">Tasks</span>
            <span>
              {d.tasks.done} done · {d.tasks.dropped} dropped · {d.tasks.createdOpen} new and still open
            </span>
          </div>
          {d.urges > 0 ? (
            <div className="kv">
              <span className="lbl">Urges passed</span>
              <span>{d.urges}</span>
            </div>
          ) : null}
        </Card>
      </div>
      <div className="col">
        <div className="section">
          <span>Habits</span>
          {d.privateHidden > 0 || includePrivate ? (
            <Button size="dense" variant="ghost" onClick={onTogglePrivate}>
              {includePrivate ? "Hide private habits" : `Show ${d.privateHidden} private (masked)`}
            </Button>
          ) : null}
        </div>
        {d.habits.length === 0 ? (
          <EmptyState title="No scheduled habits in this week" action={{ label: "Habits", to: "/habits" }} actionVariant="secondary">
            Create a habit and come back after a few days.
          </EmptyState>
        ) : (
          d.habits.map((h) => <HabitWeekCard key={h.habit.id} h={h} />)
        )}
      </div>
    </div>
  );
}

/** Plain text of what is on screen – the same denominators, only the habits shown (private ones stay out unless revealed). */
export function summaryText(d: ReviewDto): string {
  const range = `${formatDate(d.weekStart, { month: "short", day: "numeric" })} – ${formatDate(d.weekEnd, { month: "short", day: "numeric" })}`;
  const closed = d.totals.scheduled - d.totals.pending;
  const lines = [
    `Thread – weekly review ${range}${d.closed ? "" : " (still open)"}`,
    `Totals: ${d.totals.met} met · ${d.totals.missed} missed · ${d.totals.notLogged} not logged – of ${closed} closed scheduled period${closed === 1 ? "" : "s"}${d.totals.pending > 0 ? ` (+ ${d.totals.pending} open)` : ""}${d.privateHidden > 0 ? ` · excluding ${d.privateHidden} private habit${d.privateHidden === 1 ? "" : "s"}` : ""}`,
  ];
  if (d.previousTotals) {
    const prevClosed = d.previousTotals.scheduled - d.previousTotals.pending;
    lines.push(`Last week: ${d.previousTotals.met} met · ${d.previousTotals.missed} missed · ${d.previousTotals.notLogged} not logged – of ${prevClosed} closed scheduled period${prevClosed === 1 ? "" : "s"}`);
  }
  if (d.habits.length > 0) {
    lines.push("", "Habits:");
    for (const h of d.habits) lines.push(`- ${h.habit.name} (${KIND_LABEL[h.habit.kind]}): ${h.sentence}${h.pausedDays > 0 ? ` · paused ${h.pausedDays} day${h.pausedDays === 1 ? "" : "s"}` : ""}`);
  }
  lines.push(
    "",
    `Plan: blocks planned ${d.blocks.planned}, kept ${d.blocks.done}, skipped ${d.blocks.skipped} · main commitments ${d.mainCommitments.completed} of ${d.mainCommitments.set} completed · tasks ${d.tasks.done} done, ${d.tasks.dropped} dropped, ${d.tasks.createdOpen} new and still open`,
  );
  if (d.urges > 0) lines.push(`Urges passed: ${d.urges}`);
  if (d.review?.obstacle || d.review?.change) lines.push("", `Obstacle: ${d.review?.obstacle ?? "–"}`, `One change: ${d.review?.change ?? "–"}`);
  return lines.join("\n");
}

function CopySummary({ d }: { d: ReviewDto }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText(d));
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <FlexRow className="row wrap" style={{ margin: "0 0 var(--sp-8)" }}>
      <Button size="dense" variant="ghost" onClick={() => void copy()}>
        Copy summary as text
      </Button>
      {state === "copied" ? <span className="muted">Copied – private habits are included only if shown above.</span> : null}
      {state === "failed" ? <span className="muted">Clipboard not available here.</span> : null}
    </FlexRow>
  );
}

function HabitWeekCard({ h }: { h: HabitWeekSummaryDto }) {
  return (
    <Card>
      <FlexRow className="row-between">
        <Link to={`/habits/${h.habit.id}`} className="card-title title-link">
          {h.habit.name}
        </Link>
        <span className="row">
          {h.habit.archivedAt ? <Badge>Archived</Badge> : null}
          {h.habit.isPrivate ? <Badge tone="private">Private</Badge> : null}
          <Badge>{KIND_LABEL[h.habit.kind]}</Badge>
        </span>
      </FlexRow>
      <p className="rule-text" data-testid="habit-sentence">
        {h.sentence}
      </p>
      <StripWeek periods={h.periods} />
      {h.pausedDays > 0 ? (
        <p className="muted body" style={{ margin: "var(--sp-8) 0 0" }}>
          Paused {h.pausedDays} day{h.pausedDays === 1 ? "" : "s"} this week – not scheduled, so not in the numbers above.
        </p>
      ) : null}
      {h.habit.kind === "reduce" && h.counts.missed > 0 ? (
        <p className="muted body" style={{ margin: "var(--sp-8) 0 0" }}>
          Over-limit periods stay in the record, even when the following week goes better.
        </p>
      ) : null}
    </Card>
  );
}

function ChangeStep({ d, obstacle, change, setChange, kind, setKind, onBack, onSaved }: { d: ReviewDto; obstacle: string; change: string; setChange: (v: string) => void; kind: ChangeKind; setKind: (k: ChangeKind) => void; onBack: () => void; onSaved: (changeRefId: string | null) => void }) {
  const save = useSaveReview();
  const createTask = useCreateTask();
  const createBlock = useCreateBlock();
  const habits = useHabits();
  const navigate = useNavigate();
  const [blockDate, setBlockDate] = useState(addDays(d.weekEnd, 1));
  const [blockTime, setBlockTime] = useState("07:30");
  const [blockDuration, setBlockDuration] = useState(30);
  const [blockHabit, setBlockHabit] = useState("");
  const [ruleHabit, setRuleHabit] = useState("");
  const busy = save.isPending || createTask.isPending || createBlock.isPending;
  const text = change.trim();
  const reason = kind !== "none" && text === "" ? "Write the change in one line – or choose “Just note it” and leave it empty." : kind === "rule" && !ruleHabit ? "Choose which habit's rule to change." : null;

  const submit = async () => {
    let changeRefId: string | null = null;
    try {
      if (kind === "task" && text) {
        const task = await createTask.mutateAsync({ title: text.slice(0, 200), habitId: blockHabit || undefined });
        changeRefId = task.id;
      }
      if (kind === "block" && text) {
        const startMinute = timeToMinute(blockTime) ?? 450;
        const block = await createBlock.mutateAsync({ localDate: blockDate, startMinute, durationMin: blockDuration, title: text.slice(0, 120), habitId: blockHabit || null });
        changeRefId = block.id;
      }
      if (kind === "rule") changeRefId = ruleHabit || null;
      // The record is written now; the week closes in the last step.
      await save.mutateAsync({ weekStart: d.weekStart, patch: { obstacle: obstacle.trim() || null, change: text || null, changeKind: text ? kind : "none", changeRefId, completed: false } });
      if (kind === "rule" && ruleHabit) {
        void navigate(`/habits/${ruleHabit}?editRule=1`);
        return;
      }
      onSaved(changeRefId);
    } catch {
      /* errors are shown from the mutation states */
    }
  };

  return (
    <Card>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label="One change for next week" htmlFor="change" hint="One concrete, small change. It applies next week; this week stays as it was.">
          <InputField id="change" className="input" value={change} onChange={(e) => setChange(e.target.value)} placeholder="Move the writing block to 7:30, before work" />
        </Field>
        <div className="field">
          <label>Apply as</label>
          <SegmentedControl
            label="Apply the change as"
            value={kind}
            onChange={setKind}
            options={[
              { value: "task", label: "Task" },
              { value: "block", label: "Block next week" },
              { value: "rule", label: "Rule change" },
              { value: "none", label: "Just note it" },
            ]}
          />
        </div>
        {kind === "block" ? (
          <div className="grid2">
            <Field label="Day" htmlFor="blockDate">
              <InputField id="blockDate" className="input" type="date" value={blockDate} min={addDays(d.weekEnd, 1)} onChange={(e) => e.target.value && setBlockDate(e.target.value)} />
            </Field>
            <Field label="Start" htmlFor="blockTime">
              <InputField id="blockTime" className="input" type="time" value={blockTime} onChange={(e) => setBlockTime(e.target.value)} />
            </Field>
            <Field label="Duration" htmlFor="blockDuration">
              <SelectField id="blockDuration" className="select" value={blockDuration} onChange={(e) => setBlockDuration(Number(e.target.value))}>
                {DURATIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </SelectField>
            </Field>
            <Field label="Linked habit (optional)" htmlFor="blockHabit">
              <SelectField id="blockHabit" className="select" value={blockHabit} onChange={(e) => setBlockHabit(e.target.value)}>
                <option value="">—</option>
                {(habits.data ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </SelectField>
            </Field>
          </div>
        ) : null}
        {kind === "task" ? (
          <Field label="Linked habit (optional)" htmlFor="taskHabit">
            <SelectField id="taskHabit" className="select" value={blockHabit} onChange={(e) => setBlockHabit(e.target.value)}>
              <option value="">—</option>
              {(habits.data ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </SelectField>
          </Field>
        ) : null}
        {kind === "rule" ? (
          <Field label="Which habit's rule?" htmlFor="ruleHabit" hint="Opens the habit page with the rule editor; the new rule applies from today, history stays.">
            <SelectField id="ruleHabit" className="select" value={ruleHabit} onChange={(e) => setRuleHabit(e.target.value)}>
              <option value="">choose…</option>
              {(habits.data ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </SelectField>
          </Field>
        ) : null}
        {createTask.isError ? <Banner tone="warn">{describeError(createTask.error)}</Banner> : null}
        {createBlock.isError ? <Banner tone="warn">{describeError(createBlock.error)}</Banner> : null}
        {save.isError ? <Banner tone="warn">{describeError(save.error)}</Banner> : null}
        <Actions>
          <Button variant="ghost" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" variant="primary" disabled={busy} disabledReason={reason}>
            {busy ? "Saving…" : kind === "task" ? "Save as a task" : kind === "block" ? "Save as a block" : kind === "rule" ? "Save and open the rule" : "Save the note"}
          </Button>
        </Actions>
      </form>
    </Card>
  );
}

function NextWeekStep({ d, obstacle, change, kind, changeRefId, onBack }: { d: ReviewDto; obstacle: string; change: string; kind: ChangeKind; changeRefId: string | null; onBack: () => void }) {
  const nextStart = addDays(d.weekEnd, 1);
  const week = useWeek(nextStart);
  const setMain = useSetMain();
  const save = useSaveReview();
  const [firstMain, setFirstMain] = useState("");
  const close = async () => {
    try {
      if (firstMain.trim()) await setMain.mutateAsync({ date: nextStart, main: { text: firstMain.trim() } });
      await save.mutateAsync({ weekStart: d.weekStart, patch: { obstacle: obstacle.trim() || null, change: change.trim() || null, changeKind: change.trim() ? kind : "none", changeRefId, completed: true } });
    } catch {
      /* shown below */
    }
  };
  return (
    <>
      <Card>
        <h3 className="card-title">Next week at a glance</h3>
        <p className="muted body">
          {formatDate(nextStart, { month: "long", day: "numeric" })} – {formatDate(addDays(nextStart, 6), { month: "long", day: "numeric" })}. Your change{change.trim() ? ` – “${change.trim()}” –` : ""} is in place; the days below show what is planned so far.
        </p>
        {week.data ? (
          <ul className="rows">
            {week.data.days.map((day) => (
              <li key={day.date} className="row-item row-record">
                <div className="row-body">
                  <span className="row-title">{formatDate(day.date, { weekday: "long" })}</span>
                  <div className="row-meta">
                    {day.blocks.planned} block{day.blocks.planned === 1 ? "" : "s"}
                    {day.main ? ` · main: ${day.main.title}` : ""}
                    {day.due > 0 ? ` · ${day.due} due` : ""}
                  </div>
                </div>
                <div className="row-trail">
                  <ButtonLink to={`/plan?date=${day.date}`} size="dense" variant="ghost">
                    Plan
                  </ButtonLink>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted body">Loading next week…</p>
        )}
        <Field label={`Main commitment for ${formatDate(nextStart, { weekday: "long" })} (optional)`} htmlFor="first-main">
          <InputField id="first-main" className="input" value={firstMain} onChange={(e) => setFirstMain(e.target.value)} placeholder="One thing to move forward" />
        </Field>
        {setMain.isError ? <Banner tone="warn">{describeError(setMain.error)}</Banner> : null}
        {save.isError ? <Banner tone="warn">{describeError(save.error)}</Banner> : null}
        <Actions>
          <Button variant="ghost" onClick={onBack}>
            Back
          </Button>
          <Button variant="primary" disabled={setMain.isPending || save.isPending} onClick={() => void close()}>
            Close the week
          </Button>
        </Actions>
      </Card>
    </>
  );
}
