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
import { backupDue, readLastExport } from "../settings/backup-note";

/**
 * Today = do and check in. Order: active reset (the moment) → Your day (everything with a time, chronological,
 * plus tasks due today) → Habits (one-tap rows, done ones collapsed) → Reminders → Close the day.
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
      <PageHead
        title="Today"
        sub={date ? formatDate(date, { weekday: "long", month: "long", day: "numeric" }) : undefined}
        right={
          today.data ? (
            <Button size="sm" disabled={openJournal.isPending} onClick={goToJournal}>
              {journalNoteId ? "Today's note" : "+ Today's note"}
            </Button>
          ) : undefined
        }
      />
      {today.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : today.isError ? (
        <Banner tone="danger">
          {describeError(today.error)}
          <Button size="sm" onClick={() => void today.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : (
        <TodayBody data={today.data} noHabitsAtAll={noHabitsAtAll} backupDue={backupDue(readLastExport(), earliestCreatedAt(habits.data?.map((h) => h.createdAt) ?? []))} onJournal={goToJournal} journalBusy={openJournal.isPending} />
      )}
    </>
  );
}

function earliestCreatedAt(values: string[]): string | null {
  return values.length === 0 ? null : values.reduce((m, v) => (v < m ? v : m));
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function TodayBody({ data, noHabitsAtAll, backupDue, onJournal, journalBusy }: { data: TodayDto; noHabitsAtAll: boolean; backupDue: boolean; onJournal: () => void; journalBusy: boolean }) {
  const pending = data.items.filter((i) => i.habit.current?.state === "pending");
  const done = data.items.filter((i) => i.habit.current !== null && i.habit.current.state !== "pending");
  const reminders = reminderItems(data, onJournal, journalBusy, backupDue);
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
          <Agenda data={data} />
        </section>

        <section className="today-side">
          <div className="section">
            <span id="habits-title">Habits</span>
            <span>{data.items.length > 0 ? `${pending.length} to check in · ${done.length} done` : ""}</span>
          </div>
          <HabitsToday items={data.items} pending={pending} done={done} activeResets={data.activeResets} noHabitsAtAll={noHabitsAtAll} />

          <div className="section">
            <span>Reminders</span>
            <span>{reminders.length > 0 ? String(reminders.length) : ""}</span>
          </div>
          <Card data-testid="reminders">
            {reminders.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Nothing to remind you of.
              </p>
            ) : (
              reminders
            )}
            <p className="muted" style={{ margin: "8px 0 0", fontSize: 12 }}>
              Reminders never fill anything in – a day without a check-in stays “not logged”.
            </p>
          </Card>
        </section>

        <section className="today-close">
          <DayClose data={data} pending={pending} />
          {data.nowMinute >= 18 * 60 ? <Tomorrow date={data.date} /> : null}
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

function Agenda({ data }: { data: TodayDto }) {
  const { blocks, nowMinute, mainCommitment, dueTasks, date } = data;
  // A block linked to a habit shows whether the habit itself was checked in: finishing a block never counts as a check-in.
  const habitState = new Map(data.items.map((i) => [i.habit.id, i.habit.current?.state ?? null] as const));
  if (blocks.length === 0 && !mainCommitment && dueTasks.length === 0) {
    return (
      <EmptyState title="Nothing planned for today">
        Give the day a shape: one main commitment, a few blocks.{" "}
        <Link to="/plan" className="btn btn-primary" style={{ marginTop: 10 }}>
          Plan the day
        </Link>
      </EmptyState>
    );
  }
  const firstUpcoming = blocks.findIndex((b) => b.startMinute + b.durationMin > nowMinute);
  // "Next" is the block that is running or the next planned one; a started block whose time is over is not it.
  const next = blocks.find((b) => b.status === "started" && b.startMinute + b.durationMin > nowMinute) ?? blocks.find((b) => b.status === "planned" && b.startMinute + b.durationMin > nowMinute) ?? null;
  return (
    <div className="agenda">
      <MainCommitmentCard date={date} main={mainCommitment} />
      {blocks.map((b, i) => (
        <Fragment key={b.id}>
          {i === firstUpcoming ? <NowLine /> : null}
          <AgendaSlot block={b} nowMinute={nowMinute} isNext={next?.id === b.id} habitState={b.habitId ? (habitState.get(b.habitId) ?? null) : null} />
        </Fragment>
      ))}
      {blocks.length > 0 && firstUpcoming === -1 ? <NowLine /> : null}
      {dueTasks.length > 0 ? <DueTasks tasks={dueTasks} date={date} /> : null}
      <div style={{ textAlign: "center", marginTop: 4 }}>
        <Link to="/plan?open=1" className="btn btn-ghost btn-sm">
          + Add block
        </Link>
      </div>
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

function MainCommitmentCard({ date, main }: { date: string; main: DayPlanDto | null }) {
  const action = useMainAction();
  if (!main) {
    return (
      <Card className="pin" data-testid="main-commitment">
        <div className="row-between">
          <div>
            <div className="muted">Main commitment</div>
            <div className="card-title muted">Nothing committed</div>
          </div>
          <Link to="/plan" className="btn btn-sm">
            Choose one thing
          </Link>
        </div>
      </Card>
    );
  }
  return (
    <Card className="pin" data-testid="main-commitment">
      <div className="row-between">
        <div>
          <div className="muted">Main commitment{main.completedAt ? " · done" : main.mainTask ? " · task" : ""}</div>
          <div className={`card-title ${main.completedAt ? "done" : ""}`}>{main.title}</div>
        </div>
        {main.completedAt ? (
          <Button size="sm" onClick={() => action.mutate({ date, action: "reopen" })}>
            Reopen
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => action.mutate({ date, action: "complete" })}>
            Done
          </Button>
        )}
      </div>
      {action.isError ? <Banner tone="warn">{describeError(action.error)}</Banner> : null}
    </Card>
  );
}

function AgendaSlot({ block, nowMinute, isNext, habitState }: { block: BlockDto; nowMinute: number; isNext: boolean; habitState: PeriodResult["state"] | null }) {
  const update = useUpdateBlock();
  const end = block.startMinute + block.durationMin;
  // A started block whose time is over waits for an honest verdict: done or skipped – it is never closed automatically.
  const overran = block.status === "started" && end <= nowMinute;
  const running = !overran && (block.status === "started" || (block.status === "planned" && block.startMinute <= nowMinute && nowMinute < end));
  const open = block.status === "planned" || block.status === "started";
  const badge = block.status === "done" ? "done" : block.status === "skipped" ? "skipped" : overran ? "time is up" : running ? "now" : isNext ? "next" : end <= nowMinute ? "not started" : "planned";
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
          <div className="muted">
            {block.habit ? (
              <>
                habit:{" "}
                <Link to={`/habits/${block.habit.id}`} className="link">
                  {block.habit.name}
                </Link>
                {habitState === "pending" ? " · not checked in yet" : habitState === "met" || habitState === "met_full" ? " · checked in ✓" : ""}
              </>
            ) : null}
            {block.task ? `${block.habit ? " · " : ""}task: ${block.task.title}` : null}
            {block.note ? ` · ${block.note}` : null}
          </div>
        ) : null}
        {open ? (
          <div className="row wrap" style={{ marginTop: 8 }}>
            {block.status === "planned" ? (
              <Button size="sm" variant="primary" onClick={() => update.mutate({ id: block.id, patch: { status: "started" } })}>
                Start
              </Button>
            ) : null}
            <Button size="sm" onClick={() => update.mutate({ id: block.id, patch: { status: "done" } })}>
              Done
            </Button>
            <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: block.id, patch: { status: "skipped" } })}>
              Skip
            </Button>
          </div>
        ) : null}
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
                {t.dueDate && t.dueDate < date ? <Badge tone="quit">overdue · {formatDate(t.dueDate, { month: "short", day: "numeric" })}</Badge> : <Badge>today</Badge>}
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

function HabitsToday({ items, pending, done, activeResets, noHabitsAtAll }: { items: TodayItemDto[]; pending: TodayItemDto[]; done: TodayItemDto[]; activeResets: ActiveResetDto[]; noHabitsAtAll: boolean }) {
  if (items.length === 0) {
    return noHabitsAtAll ? (
      <WelcomeCard />
    ) : (
      <EmptyState title="Nothing scheduled today">
        <Link to="/habits/new" className="btn btn-primary" style={{ marginTop: 10 }}>
          Create a habit
        </Link>
      </EmptyState>
    );
  }
  const sessionFor = (id: string) => activeResets.find((r) => r.habit.id === id)?.session ?? null;
  return (
    <Card data-testid="habits-today">
      {pending.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          Everything scheduled today has a check-in.
        </p>
      ) : (
        pending.map((item) => <HabitRow key={item.habit.id} item={item} activeSession={sessionFor(item.habit.id)} />)
      )}
      {done.length > 0 ? (
        <details className="done-list">
          <summary>Done today ({done.length})</summary>
          {done.map((item) => (
            <HabitRow key={item.habit.id} item={item} activeSession={sessionFor(item.habit.id)} />
          ))}
        </details>
      ) : null}
    </Card>
  );
}

function HabitRow({ item, activeSession }: { item: TodayItemDto; activeSession: ActiveResetDto["session"] | null }) {
  const h = item.habit;
  return (
    <div className="habit-row" data-testid="habit-row">
      <div>
        <div className="row wrap" style={{ gap: 6 }}>
          <Link to={`/habits/${h.id}`} className="card-title link" style={{ fontSize: 15 }}>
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
        <CheckinControls habit={h} entries={item.entries} compact />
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

// ---- Reminders ---------------------------------------------------------------------

function reminderItems(data: TodayDto, onJournal: () => void, journalBusy: boolean, backupIsDue: boolean): ReactNode[] {
  const items: ReactNode[] = [];
  if (backupIsDue) {
    items.push(
      <div className="rem" key="backup">
        <span>No backup from this device in a while – a JSON export takes a moment.</span>
        <Link to="/settings" className="btn btn-sm btn-ghost">
          Your data
        </Link>
      </div>,
    );
  }
  if (data.reviewNudge) {
    items.push(
      <div className="rem" key="review">
        <span>Last week has no review yet – one obstacle, one change.</span>
        <Link to={`/review?week=${data.reviewNudge.weekStart}`} className="btn btn-sm">
          Review last week
        </Link>
      </div>,
    );
  }
  if (data.yesterdayUnlogged.length === 1) {
    const h = data.yesterdayUnlogged[0]!;
    items.push(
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
    items.push(
      <div className="rem" key="yesterday">
        <span>Yesterday: {data.yesterdayUnlogged.length} habits without a check-in.</span>
        <Link to="/habits" className="btn btn-sm btn-ghost">
          Habits
        </Link>
      </div>,
    );
  }
  for (const p of data.pausesEnding) {
    items.push(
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
  if (data.journalNoteId === null) {
    items.push(
      <div className="rem" key="journal">
        <span>No note for today yet.</span>
        <Button size="sm" variant="ghost" disabled={journalBusy} onClick={onJournal}>
          Write one
        </Button>
      </div>,
    );
  }
  return items;
}

// ---- Close the day -----------------------------------------------------------------

/** Honest end-of-day view: what is still open. Nothing is ever filled in automatically. */
function DayClose({ data, pending }: { data: TodayDto; pending: TodayItemDto[] }) {
  const unconfirmed = data.items.filter((i) => i.habit.current?.progress.kind === "reduce" && i.habit.current.progress.confirmedTotal === null && i.habit.current.progress.eventsTotal > 0);
  const main = data.mainCommitment;
  const mainOpen = main !== null && main.completedAt === null;
  const due = data.dueTasks.length;
  const anything = pending.length > 0 || unconfirmed.length > 0 || mainOpen || data.blocksLeft > 0 || due > 0;
  return (
    <>
      <div className="section">
        <span>Close the day</span>
        <span>{anything ? "" : "all clear"}</span>
      </div>
      <Card data-testid="day-close">
        {anything ? (
          <ul className="plain">
            {pending.map((i) => (
              <li key={i.habit.id}>
                <b>{i.habit.name}</b> – not checked in yet{unconfirmed.some((u) => u.habit.id === i.habit.id) ? " (events recorded, total unconfirmed)" : ""}
              </li>
            ))}
            {main !== null && mainOpen ? <li>Main commitment still open: {main.title}</li> : null}
            {data.blocksLeft > 0 ? <li>{plural(data.blocksLeft, "block")} not finished</li> : null}
            {due > 0 ? <li>{plural(due, "task")} due today or overdue</li> : null}
          </ul>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Everything scheduled today has a check-in.
          </p>
        )}
        <p className="muted" style={{ margin: "8px 0 0" }}>
          A day without a check-in stays “not logged” – it never counts as done, and nothing is filled in for you.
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
    <Card data-testid="tomorrow">
      <div className="row-between">
        <div>
          <div className="muted">Tomorrow</div>
          <div>{parts.join(" · ")}</div>
        </div>
        <Link to={`/plan?date=${tomorrow}`} className="btn btn-sm">
          Plan tomorrow
        </Link>
      </div>
    </Card>
  );
}

/** An explicitly started reset plan sits above everything. Masked habits show only their label. */
function ActiveResetBanner({ reset }: { reset: ActiveResetDto }) {
  const end = useEndReset();
  return (
    <Card className="reset-banner" data-testid="active-reset">
      <div className="row-between">
        <b>Reset plan active · {reset.habit.name}</b>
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
        <Button size="sm" variant="primary" disabled={end.isPending} onClick={() => end.mutate({ id: reset.session.id, outcome: "urge_passed" })}>
          Urge passed
        </Button>
        <Button size="sm" variant="ghost" disabled={end.isPending} onClick={() => end.mutate({ id: reset.session.id, outcome: "dismissed" })}>
          Dismiss
        </Button>
      </div>
    </Card>
  );
}
