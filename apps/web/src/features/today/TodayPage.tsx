import { addDays, type ActiveResetDto, type BlockDto, type DayPlanDto, type PeriodResult, type TaskDto, type TodayDto, type TodayItemDto } from "@thread/core";
import { Fragment, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useEndReset, useHabits, useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { useMainAction, useOpenDayNote, useUpdateBlock, useUpdateTask, useWeek } from "../../api/planner";
import { Badge, Banner, Button, Card, EmptyState, PageHead } from "../../design/components";
import { CheckinControls } from "../habits/CheckinControls";
import { formatDate, KIND_LABEL, KIND_TONE, progressText, streakText } from "../habits/format";
import { QuickReset } from "../habits/QuickReset";
import { formatMinute } from "../plan/format";

/**
 * Today = do and check in. Three sections: Your day (the agenda), Habits (to check in), Still open (the evening).
 * Exactly one control on the page is visually primary: the current block's action if a block is running now,
 * otherwise the first open check-in. Nothing here is ever filled in automatically.
 */
export function TodayPage() {
  const today = useToday();
  const habits = useHabits();
  const date = today.data?.date;
  const journalNoteId = today.data?.journalNoteId ?? null;
  const openJournal = useOpenDayNote();
  const navigate = useNavigate();
  const noHabitsAtAll = habits.data !== undefined && habits.data.length === 0;

  const goToJournal = () => {
    if (!date) return;
    if (journalNoteId) void navigate(`/notebook/${journalNoteId}`);
    else openJournal.mutate(date, { onSuccess: (n) => void navigate(`/notebook/${n.id}`) });
  };

  return (
    <>
      <PageHead title="Today" sub={date ? formatDate(date, { weekday: "long", month: "long", day: "numeric" }) : undefined} />
      {today.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : today.isError ? (
        <Banner tone="danger">
          Today didn't load. {describeError(today.error)}
          <Button size="sm" onClick={() => void today.refetch()}>
            Try again
          </Button>
        </Banner>
      ) : (
        <TodayBody data={today.data} noHabitsAtAll={noHabitsAtAll} onJournal={goToJournal} journalBusy={openJournal.isPending} />
      )}
    </>
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

type Primary = { kind: "block"; id: string } | { kind: "habit"; id: string } | null;

/** The one action that gets primary emphasis: a block running right now, otherwise the first open check-in. */
function choosePrimary(data: TodayDto, pending: TodayItemDto[]): Primary {
  const now = data.nowMinute;
  const current = data.blocks.find((b) => (b.status === "planned" || b.status === "started") && b.startMinute <= now && now < b.startMinute + b.durationMin);
  if (current) return { kind: "block", id: current.id };
  if (pending[0]) return { kind: "habit", id: pending[0].habit.id };
  return null;
}

function TodayBody({ data, noHabitsAtAll, onJournal, journalBusy }: { data: TodayDto; noHabitsAtAll: boolean; onJournal: () => void; journalBusy: boolean }) {
  const pending = data.items.filter((i) => i.habit.current?.state === "pending");
  const done = data.items.filter((i) => i.habit.current !== null && i.habit.current.state !== "pending");
  const primary = choosePrimary(data, pending);
  const summary = [plural(data.blocks.length, "block"), `${plural(pending.length, "habit")} to check in`, data.dueTasks.length > 0 ? `${data.dueTasks.length} due` : null].filter(Boolean).join(" · ");

  return (
    <>
      <p className="muted today-summary">{summary}</p>
      {data.activeResets.map((r) => (
        <ActiveResetBanner key={r.session.id} reset={r} />
      ))}
      <div className="today-grid">
        <section className="today-agenda" aria-labelledby="agenda-title">
          <div className="section">
            <span id="agenda-title">Your day</span>
            <Link to="/plan" className="link muted">
              Plan ›
            </Link>
          </div>
          <Agenda data={data} primary={primary} />
        </section>

        <section className="today-side">
          <div className="section">
            <span id="habits-title">Habits</span>
            <span>{data.items.length > 0 ? `${pending.length} to check in · ${done.length} done` : ""}</span>
          </div>
          <HabitsToday items={data.items} pending={pending} done={done} activeResets={data.activeResets} noHabitsAtAll={noHabitsAtAll} primary={primary} />
        </section>

        <section className="today-close">
          <StillOpen data={data} pending={pending} onJournal={onJournal} journalBusy={journalBusy} />
          <p className="muted" style={{ textAlign: "center", marginTop: 18 }}>
            <Link to="/review" className="link">
              Weekly review ›
            </Link>
          </p>
        </section>
      </div>
    </>
  );
}

// ---- Your day ----------------------------------------------------------------------

function Agenda({ data, primary }: { data: TodayDto; primary: Primary }) {
  const { blocks, nowMinute, mainCommitment, dueTasks, date } = data;
  // A block linked to a habit says whether the habit itself was checked in: finishing a block is never a check-in.
  const habitState = new Map(data.items.map((i) => [i.habit.id, i.habit.current?.state ?? null] as const));
  const earlier = blocks.filter((b) => b.status === "done" || b.status === "skipped");
  const open = blocks.filter((b) => b.status === "planned" || b.status === "started");
  const firstUpcoming = open.findIndex((b) => b.startMinute + b.durationMin > nowMinute);
  const next = open.find((b) => b.status === "started" && b.startMinute + b.durationMin > nowMinute) ?? open.find((b) => b.status === "planned" && b.startMinute + b.durationMin > nowMinute) ?? null;

  return (
    <div className="agenda">
      <MainCommitmentCard date={date} main={mainCommitment} />
      {earlier.length > 0 ? (
        <details className="done-list" data-testid="earlier-today">
          <summary>Earlier today ({earlier.length})</summary>
          {earlier.map((b) => (
            <div key={b.id} className="earlier-block" data-testid="earlier-block">
              <span className="slot-time">{formatMinute(b.startMinute)}</span>
              <span className="slot-title">{b.title}</span>
              <span className={`badge status-${b.status}`}>{b.status}</span>
            </div>
          ))}
        </details>
      ) : null}
      {open.length === 0 ? (
        <EmptyState title="No blocks planned yet">
          Choose one thing to focus on, then add time if it helps.{" "}
          <Link to="/plan?open=1" className="btn btn-sm" style={{ marginTop: 10 }}>
            Plan a block
          </Link>
        </EmptyState>
      ) : (
        open.map((b, i) => (
          <Fragment key={b.id}>
            {i === firstUpcoming ? <NowLine /> : null}
            <AgendaSlot block={b} nowMinute={nowMinute} isNext={next?.id === b.id} habitState={b.habitId ? (habitState.get(b.habitId) ?? null) : null} emphasis={primary?.kind === "block" && primary.id === b.id ? "primary" : "normal"} />
          </Fragment>
        ))
      )}
      {open.length > 0 && firstUpcoming === -1 ? <NowLine /> : null}
      {dueTasks.length > 0 ? <DueTasks tasks={dueTasks} date={date} /> : null}
      {open.length > 0 ? (
        <div style={{ textAlign: "center", marginTop: 4 }}>
          <Link to="/plan?open=1" className="btn btn-ghost btn-sm">
            + Add block
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function NowLine() {
  return (
    <div className="nowline">
      now
      <i aria-hidden="true" />
    </div>
  );
}

/** One daily focus. Unset: a quiet link, never a competing button. Set: the only filled surface on the agenda. */
function MainCommitmentCard({ date, main }: { date: string; main: DayPlanDto | null }) {
  const action = useMainAction();
  if (!main) {
    return (
      <p className="muted quiet-line" data-testid="main-commitment">
        No main commitment yet.{" "}
        <Link to="/plan" className="link">
          Choose one thing ›
        </Link>
      </p>
    );
  }
  return (
    <Card className={`pin${main.completedAt ? "" : " emphasis"}`} data-testid="main-commitment">
      <div className="row-between">
        <div>
          <div className="muted">Main commitment{main.completedAt ? " · done" : main.mainTask ? " · task" : ""}</div>
          <div className={`card-title ${main.completedAt ? "done" : ""}`}>{main.title}</div>
        </div>
        {main.completedAt ? (
          <Button size="sm" variant="ghost" onClick={() => action.mutate({ date, action: "reopen" })}>
            Reopen
          </Button>
        ) : (
          <Button size="sm" onClick={() => action.mutate({ date, action: "complete" })}>
            Done
          </Button>
        )}
      </div>
      {action.isError ? <Banner tone="warn">{describeError(action.error)}</Banner> : null}
    </Card>
  );
}

function AgendaSlot({ block, nowMinute, isNext, habitState, emphasis }: { block: BlockDto; nowMinute: number; isNext: boolean; habitState: PeriodResult["state"] | null; emphasis: "primary" | "normal" }) {
  const update = useUpdateBlock();
  const end = block.startMinute + block.durationMin;
  // A started block whose time is over waits for an honest verdict: done or skipped – it is never closed automatically.
  const overran = block.status === "started" && end <= nowMinute;
  const running = !overran && (block.status === "started" || (block.status === "planned" && block.startMinute <= nowMinute && nowMinute < end));
  const badge = overran ? "time is up" : running ? "now" : isNext ? "next" : end <= nowMinute ? "not started" : "planned";
  const mainVariant = emphasis === "primary" ? "primary" : "default";
  return (
    <Card className={`slot ${block.status}${running ? " now" : ""}`} data-testid="agenda-block">
      <div className="slot-time">
        {formatMinute(block.startMinute)} <small>– {formatMinute(Math.min(1439, end))}</small>
      </div>
      <div>
        <div className="row-between">
          <span className="slot-title">{block.title}</span>
          <span className={`badge status-${block.status}`}>{badge}</span>
        </div>
        {block.habit || block.task || block.note ? (
          <div className="muted relation">
            {block.habit ? (
              <>
                Habit{" "}
                <Link to={`/habits/${block.habit.id}`} className="link">
                  {block.habit.name}
                </Link>
                {habitState === "met" || habitState === "met_full" ? " · checked in ✓" : " · check in separately"}
              </>
            ) : null}
            {block.task ? `${block.habit ? " · " : ""}Task ${block.task.title} · finish this` : null}
            {block.note ? ` · ${block.note}` : null}
          </div>
        ) : null}
        <div className="row wrap" style={{ marginTop: 8 }}>
          {block.status === "planned" ? (
            <Button size="sm" variant={mainVariant} onClick={() => update.mutate({ id: block.id, patch: { status: "started" } })}>
              Start
            </Button>
          ) : null}
          <Button size="sm" variant={block.status === "started" ? mainVariant : "ghost"} onClick={() => update.mutate({ id: block.id, patch: { status: "done" } })}>
            Done
          </Button>
          <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: block.id, patch: { status: "skipped" } })}>
            Skip
          </Button>
        </div>
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      </div>
    </Card>
  );
}

/** Tasks due today or overdue, without a time. Ticking is the same honest action as in Plan; "Plan" gives them a slot. */
function DueTasks({ tasks, date }: { tasks: TaskDto[]; date: string }) {
  const update = useUpdateTask();
  const navigate = useNavigate();
  return (
    <Card data-testid="due-tasks">
      <div className="muted" style={{ marginBottom: 4 }}>
        Anytime today
      </div>
      <ul className="tasks">
        {tasks.map((t) => (
          <li key={t.id} className="task-row">
            <label className="check" style={{ margin: 0, flex: 1 }}>
              <input type="checkbox" checked={false} disabled={update.isPending} onChange={() => update.mutate({ id: t.id, patch: { status: "done" } })} aria-label={`Done: ${t.title}`} />
              <span>
                {t.title}
                {t.dueDate && t.dueDate < date ? <Badge tone="reduce">overdue · {formatDate(t.dueDate, { month: "short", day: "numeric" })}</Badge> : <Badge>today</Badge>}
              </span>
            </label>
            <Button size="sm" variant="ghost" aria-label={`Plan a block for: ${t.title}`} onClick={() => void navigate(`/plan?date=${date}&open=1&task=${t.id}&title=${encodeURIComponent(t.title.slice(0, 120))}`)}>
              Plan
            </Button>
          </li>
        ))}
      </ul>
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
    </Card>
  );
}

// ---- Habits ------------------------------------------------------------------------

function HabitsToday({ items, pending, done, activeResets, noHabitsAtAll, primary }: { items: TodayItemDto[]; pending: TodayItemDto[]; done: TodayItemDto[]; activeResets: ActiveResetDto[]; noHabitsAtAll: boolean; primary: Primary }) {
  if (items.length === 0) {
    return noHabitsAtAll ? (
      <WelcomeCard />
    ) : (
      <EmptyState title="No habits are due today.">
        <Link to="/habits" className="btn btn-sm" style={{ marginTop: 10 }}>
          Habits
        </Link>
      </EmptyState>
    );
  }
  const sessionFor = (id: string) => activeResets.find((r) => r.habit.id === id)?.session ?? null;
  return (
    <Card data-testid="habits-today">
      {pending.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          All habits due today have a check-in.
        </p>
      ) : (
        pending.map((item) => <HabitRow key={item.habit.id} item={item} activeSession={sessionFor(item.habit.id)} emphasis={primary?.kind === "habit" && primary.id === item.habit.id ? "primary" : "secondary"} />)
      )}
      {done.length > 0 ? (
        <details className="done-list">
          <summary>Done today ({done.length})</summary>
          {done.map((item) => (
            <HabitRow key={item.habit.id} item={item} activeSession={sessionFor(item.habit.id)} emphasis="secondary" />
          ))}
        </details>
      ) : null}
    </Card>
  );
}

function HabitRow({ item, activeSession, emphasis }: { item: TodayItemDto; activeSession: ActiveResetDto["session"] | null; emphasis: "primary" | "secondary" }) {
  const h = item.habit;
  return (
    <div className={`habit-row${emphasis === "primary" ? " primary" : ""}`} data-testid="habit-row">
      <div>
        <div className="row wrap" style={{ gap: 6 }}>
          <Link to={`/habits/${h.id}`} className="card-title link" style={{ fontSize: "var(--fs-16)" }}>
            {h.name}
          </Link>
          {h.isPrivate && !h.masked ? <Badge>Private</Badge> : null}
          <Badge tone={KIND_TONE[h.kind]}>{KIND_LABEL[h.kind]}</Badge>
        </div>
        <div className={`state-line state state-${h.current?.state ?? "pending"}`}>
          {h.current ? progressText(h.current) : ""} <span className="muted">· {streakText(h)}</span>
        </div>
      </div>
      <div className="habit-actions">
        <CheckinControls habit={h} entries={item.entries} compact emphasis={emphasis} />
        {h.kind === "quit" ? <QuickReset habit={h} activeSession={activeSession} compact /> : null}
      </div>
    </div>
  );
}

/** First run: the loop in four lines, then the two ways in. */
function WelcomeCard() {
  return (
    <Card data-testid="welcome">
      <h2 className="card-title">How Thread works</h2>
      <ol className="plain loop">
        <li>
          <b>Set a rule</b> you can read in one sentence – build, reduce or quit something.
        </li>
        <li>
          <b>Decide what to do in the moment</b> – a reason and up to three pre-chosen actions for when it gets hard.
        </li>
        <li>
          <b>Check in honestly</b> – a day without a check-in stays “not logged”. It never counts as done.
        </li>
        <li>
          <b>Adjust the plan</b> in the weekly review: one obstacle, one change – as a task, a block or a rule change.
        </li>
      </ol>
      <div className="row wrap" style={{ marginTop: 12 }}>
        <Link to="/habits/new" className="btn btn-primary">
          Create your first habit
        </Link>
        <Link to="/notebook" className="btn btn-ghost">
          Start with a note
        </Link>
      </div>
    </Card>
  );
}

// ---- Still open (the evening) -------------------------------------------------------

/** What has no recorded outcome yet, the day note and tomorrow. Nothing here is resolved for you. */
function StillOpen({ data, pending, onJournal, journalBusy }: { data: TodayDto; pending: TodayItemDto[]; onJournal: () => void; journalBusy: boolean }) {
  const unconfirmed = new Set(data.items.filter((i) => i.habit.current?.progress.kind === "reduce" && i.habit.current.progress.confirmedTotal === null && i.habit.current.progress.eventsTotal > 0).map((i) => i.habit.id));
  const main = data.mainCommitment;
  const rows: ReactNode[] = [];
  for (const i of pending) {
    rows.push(
      <div className="rem" key={`h-${i.habit.id}`}>
        <span>
          <b>{i.habit.name}</b> – not checked in yet{unconfirmed.has(i.habit.id) ? " (events recorded, total unconfirmed)" : ""}
        </span>
      </div>,
    );
  }
  if (main !== null && main.completedAt === null) rows.push(<div className="rem" key="main"><span>Main commitment still open: {main.title}</span></div>);
  if (data.blocksLeft > 0) rows.push(<div className="rem" key="blocks"><span>{plural(data.blocksLeft, "block")} not finished</span></div>);
  if (data.dueTasks.length > 0) rows.push(<div className="rem" key="due"><span>{plural(data.dueTasks.length, "task")} due today or overdue</span></div>);
  if (data.yesterdayUnlogged.length === 1) {
    const h = data.yesterdayUnlogged[0]!;
    rows.push(
      <div className="rem" key="yesterday">
        <span>
          Yesterday: <b>{h.name}</b> has no check-in.
        </span>
        <Link to={`/habits/${h.habitId}`} className="btn btn-sm btn-ghost">
          Log a past day
        </Link>
      </div>,
    );
  } else if (data.yesterdayUnlogged.length > 1) {
    rows.push(
      <div className="rem" key="yesterday">
        <span>Yesterday: {data.yesterdayUnlogged.length} habits without a check-in.</span>
        <Link to="/habits" className="btn btn-sm btn-ghost">
          Habits
        </Link>
      </div>,
    );
  }
  for (const p of data.pausesEnding) {
    rows.push(
      <div className="rem" key={`pause-${p.habitId}`}>
        <span>
          Pause for <b>{p.name}</b> ends {p.until === data.date ? "today" : formatDate(p.until, { weekday: "long" })}.
        </span>
        <Link to={`/habits/${p.habitId}`} className="btn btn-sm btn-ghost">
          Open
        </Link>
      </div>,
    );
  }
  if (data.reviewNudge) {
    rows.push(
      <div className="rem" key="review">
        <span>Last week has no review yet.</span>
        <Link to={`/review?week=${data.reviewNudge.weekStart}`} className="btn btn-sm">
          Review last week
        </Link>
      </div>,
    );
  }
  const openCount = rows.length;
  rows.push(
    <div className="rem" key="journal">
      <span>{data.journalNoteId === null ? "No note for today yet." : "Today's note"}</span>
      <Button size="sm" variant="ghost" disabled={journalBusy} onClick={onJournal}>
        {data.journalNoteId === null ? "Write one" : "Open"}
      </Button>
    </div>,
  );

  return (
    <>
      <div className="section">
        <span>Still open</span>
        <span>{openCount === 0 ? "all clear" : ""}</span>
      </div>
      <Card data-testid="still-open">
        {openCount === 0 ? (
          <p className="muted" style={{ margin: "0 0 4px" }}>
            Nothing is waiting for a check-in.
          </p>
        ) : null}
        {rows}
        {data.nowMinute >= 18 * 60 ? <Tomorrow date={data.date} /> : null}
        <p className="muted" style={{ margin: "8px 0 0", fontSize: "var(--fs-12)" }}>
          Nothing is recorded until you check in.
        </p>
      </Card>
    </>
  );
}

/** From the evening on: a glance at tomorrow, so planning it becomes part of closing today. */
function Tomorrow({ date }: { date: string }) {
  const tomorrow = addDays(date, 1);
  const week = useWeek(tomorrow);
  const day = week.data?.days?.find((d) => d.date === tomorrow);
  if (!day) return null;
  const parts = [plural(day.blocks.planned, "block"), day.main ? `main commitment: ${day.main.title}` : "no main commitment yet", day.due > 0 ? `${plural(day.due, "task")} due` : null].filter(Boolean);
  return (
    <div className="rem" data-testid="tomorrow">
      <span>Tomorrow: {parts.join(" · ")}</span>
      <Link to={`/plan?date=${tomorrow}`} className="btn btn-sm">
        Plan tomorrow
      </Link>
    </div>
  );
}

/** An explicitly started reset plan sits above everything. Masked habits show only their label. */
function ActiveResetBanner({ reset }: { reset: ActiveResetDto }) {
  const end = useEndReset();
  return (
    <Card className="reset-banner" data-testid="active-reset">
      <div className="row-between">
        <b>A reset plan is open · {reset.habit.name}</b>
        <Link to={`/habits/${reset.habit.id}`} className="btn btn-sm">
          Open plan
        </Link>
      </div>
      {reset.session.chosenAction ? (
        <p className="action" style={{ margin: "8px 0" }}>
          {reset.session.chosenAction}
        </p>
      ) : (
        <p className="muted" style={{ margin: "6px 0" }}>
          Your chosen action is on the habit page.
        </p>
      )}
      {end.isError ? <Banner tone="warn">{describeError(end.error)}</Banner> : null}
      <div className="row">
        <Button size="sm" variant="accent" disabled={end.isPending} onClick={() => end.mutate({ id: reset.session.id, outcome: "urge_passed" })}>
          Urge passed
        </Button>
        <Button size="sm" variant="ghost" disabled={end.isPending} onClick={() => end.mutate({ id: reset.session.id, outcome: "dismissed" })}>
          Dismiss
        </Button>
      </div>
    </Card>
  );
}
