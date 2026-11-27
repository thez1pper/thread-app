import { addDays, rateText, type ChangeKind, type HabitWeekSummaryDto, type ReviewDto } from "@thread/core";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useHabits } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { useCreateBlock, useCreateTask } from "../../api/planner";
import { useReview, useSaveReview } from "../../api/review";
import { Actions, Badge, Banner, Button, Card, EmptyState, Field, PageHead, SegmentedControl, Stat } from "../../design/components";
import { formatDate, KIND_LABEL } from "../habits/format";
import { DURATIONS, timeToMinute } from "../plan/format";
import { StripWeek } from "./Charts";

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
        sub={d ? `${formatDate(d.weekStart, { month: "long", day: "numeric" })} – ${formatDate(d.weekEnd, { month: "long", day: "numeric" })} · ${d.closed ? "closed" : "still open"}` : undefined}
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
        <ReviewBody d={d!} includePrivate={includePrivate} onTogglePrivate={() => setIncludePrivate((v) => !v)} />
      )}
    </>
  );
}

function ReviewBody({ d, includePrivate, onTogglePrivate }: { d: ReviewDto; includePrivate: boolean; onTogglePrivate: () => void }) {
  const closedCount = d.totals.scheduled - d.totals.pending;
  const rate = rateText(d.totals);
  return (
    <>
      {!d.closed ? <Banner tone="info">Week still open. Pending periods are not included as met or missed.</Banner> : null}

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

          <div className="section">
            <span>Habits</span>
            {d.privateHidden > 0 || includePrivate ? (
              <Button size="dense" variant="ghost" onClick={onTogglePrivate}>
                {includePrivate ? "Hide private habits" : `Show ${d.privateHidden} private (masked)`}
              </Button>
            ) : null}
          </div>
          {d.habits.length === 0 ? (
            <EmptyState title="No scheduled habits in this week" action={{ label: "Habits", to: "/habits" }}>
              Create a habit and come back after a few days.
            </EmptyState>
          ) : (
            d.habits.map((h) => <HabitWeekCard key={h.habit.id} h={h} />)
          )}

          <div className="section">
            <span>Plan</span>
          </div>
          <Card>
            <div className="kv">
              <span className="lbl">Main commitments</span>
              <span>
                {d.mainCommitments.completed} of {d.mainCommitments.set} completed
              </span>
            </div>
            <div className="kv">
              <span className="lbl">Blocks</span>
              <span>
                Blocks planned {d.blocks.planned}, kept {d.blocks.done}, skipped {d.blocks.skipped}.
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
          {d.previous?.change ? (
            <>
              <div className="section">
                <span>Last week's change</span>
              </div>
              <Card data-testid="previous-change">
                <p className="quote">“{d.previous.change}”</p>
                {d.previous.obstacle ? <p className="muted body">Obstacle then: {d.previous.obstacle}</p> : null}
                <p className="muted body" style={{ margin: 0 }}>
                  Did it help? Look at the numbers – and decide the next change below.
                </p>
              </Card>
            </>
          ) : null}

          <div className="section">
            <span>Obstacle → one change</span>
          </div>
          <ChangeForm d={d} />
        </div>
      </div>
    </>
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
    `Plan: main commitments ${d.mainCommitments.completed} of ${d.mainCommitments.set} completed · blocks planned ${d.blocks.planned}, kept ${d.blocks.done}, skipped ${d.blocks.skipped} · tasks ${d.tasks.done} done, ${d.tasks.dropped} dropped, ${d.tasks.createdOpen} new and still open`,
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
    <div className="row wrap" style={{ margin: "0 0 var(--sp-8)" }}>
      <Button size="dense" variant="ghost" onClick={() => void copy()}>
        Copy summary as text
      </Button>
      {state === "copied" ? <span className="muted">Copied – private habits are included only if shown above.</span> : null}
      {state === "failed" ? <span className="muted">Clipboard not available here.</span> : null}
    </div>
  );
}

function HabitWeekCard({ h }: { h: HabitWeekSummaryDto }) {
  return (
    <Card>
      <div className="row-between">
        <Link to={`/habits/${h.habit.id}`} className="card-title title-link">
          {h.habit.name}
        </Link>
        <span className="row">
          {h.habit.archivedAt ? <Badge>Archived</Badge> : null}
          {h.habit.isPrivate ? <Badge tone="private">Private</Badge> : null}
          <Badge>{KIND_LABEL[h.habit.kind]}</Badge>
        </span>
      </div>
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

function ChangeForm({ d }: { d: ReviewDto }) {
  const save = useSaveReview();
  const createTask = useCreateTask();
  const createBlock = useCreateBlock();
  const habits = useHabits();
  const navigate = useNavigate();
  const [obstacle, setObstacle] = useState(d.review?.obstacle ?? "");
  const [change, setChange] = useState(d.review?.change ?? "");
  const [kind, setKind] = useState<ChangeKind>(d.review?.changeKind ?? "task");
  const [blockDate, setBlockDate] = useState(addDays(d.weekEnd, 1));
  const [blockTime, setBlockTime] = useState("07:30");
  const [blockDuration, setBlockDuration] = useState(30);
  const [blockHabit, setBlockHabit] = useState("");
  const [ruleHabit, setRuleHabit] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const busy = save.isPending || createTask.isPending || createBlock.isPending;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = change.trim();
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
      await save.mutateAsync({ weekStart: d.weekStart, patch: { obstacle: obstacle.trim() || null, change: text || null, changeKind: text ? kind : "none", changeRefId, completed: true } });
      setDone(kind === "task" ? "Saved. The change is now a task in Plan." : kind === "block" ? "Saved. The change is a block next week." : kind === "rule" ? "Saved. Apply the rule change on the habit page." : "Saved.");
      if (kind === "rule" && ruleHabit) void navigate(`/habits/${ruleHabit}?editRule=1`);
    } catch {
      /* errors are shown from the mutation states */
    }
  };

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)}>
        <Field label="Recurring obstacle" htmlFor="obstacle" hint="What kept getting in the way this week?">
          <textarea id="obstacle" className="textarea short" value={obstacle} onChange={(e) => setObstacle(e.target.value)} placeholder="Too tired to write in the evening – Friday dropped entirely." />
        </Field>
        <Field label="One change for next week" htmlFor="change" hint="One concrete, small change. It applies next week; this week stays as it was.">
          <input id="change" className="input" value={change} onChange={(e) => setChange(e.target.value)} placeholder="Move the writing block to 7:30, before work" />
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
              <input id="blockDate" className="input" type="date" value={blockDate} min={addDays(d.weekEnd, 1)} onChange={(e) => e.target.value && setBlockDate(e.target.value)} />
            </Field>
            <Field label="Start" htmlFor="blockTime">
              <input id="blockTime" className="input" type="time" value={blockTime} onChange={(e) => setBlockTime(e.target.value)} />
            </Field>
            <Field label="Duration" htmlFor="blockDuration">
              <select id="blockDuration" className="select" value={blockDuration} onChange={(e) => setBlockDuration(Number(e.target.value))}>
                {DURATIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Linked habit (optional)" htmlFor="blockHabit">
              <select id="blockHabit" className="select" value={blockHabit} onChange={(e) => setBlockHabit(e.target.value)}>
                <option value="">—</option>
                {(habits.data ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}
        {kind === "task" ? (
          <Field label="Linked habit (optional)" htmlFor="taskHabit">
            <select id="taskHabit" className="select" value={blockHabit} onChange={(e) => setBlockHabit(e.target.value)}>
              <option value="">—</option>
              {(habits.data ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {kind === "rule" ? (
          <Field label="Which habit's rule?" htmlFor="ruleHabit" hint="Opens the habit page with the rule editor; the new rule applies from today, history stays.">
            <select id="ruleHabit" className="select" value={ruleHabit} onChange={(e) => setRuleHabit(e.target.value)}>
              <option value="">choose…</option>
              {(habits.data ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {createTask.isError ? <Banner tone="warn">{describeError(createTask.error)}</Banner> : null}
        {createBlock.isError ? <Banner tone="warn">{describeError(createBlock.error)}</Banner> : null}
        {save.isError ? <Banner tone="warn">{describeError(save.error)}</Banner> : null}
        {done ? <Banner tone="info">{done}</Banner> : null}
        <Actions>
          {d.review?.completedAt ? <span className="muted">Reviewed {new Date(d.review.completedAt).toLocaleDateString("en")}</span> : null}
          <Button type="submit" variant="primary" disabled={busy} disabledReason={kind === "rule" && !ruleHabit ? "Choose which habit's rule to change." : null}>
            {busy ? "Saving…" : d.review?.completedAt ? "Update review" : "Save review"}
          </Button>
        </Actions>
      </form>
    </Card>
  );
}
