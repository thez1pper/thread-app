import type { ActiveResetDto, BlockDto, DayPlanDto, TaskDto, TodayDto } from "@thread/core";
import { Link, useNavigate } from "react-router";
import { useEndReset, useHabits, useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { useMainAction, useOpenDayNote, useUpdateBlock, useUpdateTask } from "../../api/planner";
import { Badge, Banner, Button, Card, EmptyState, PageHead } from "../../design/components";
import { CheckinControls } from "../habits/CheckinControls";
import { formatDate, KIND_LABEL, KIND_TONE, streakText } from "../habits/format";
import { QuickReset } from "../habits/QuickReset";
import { rangeText } from "../plan/format";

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

      {today.data?.reviewNudge ? (
        <Banner tone="info">
          Last week has no review yet – one obstacle, one change, a few minutes.
          <Link to={`/review?week=${today.data.reviewNudge.weekStart}`} className="btn btn-sm">
            Review last week
          </Link>
        </Banner>
      ) : null}
      {today.data?.activeResets.map((r) => <ActiveResetBanner key={r.session.id} reset={r} />)}

      <div className="section">
        <span>Check-ins</span>
        <span>{today.data ? `${today.data.items.filter((i) => i.habit.current && i.habit.current.state !== "pending").length} of ${today.data.items.length} checked in` : ""}</span>
      </div>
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
      ) : today.data.items.length === 0 ? (
        noHabitsAtAll ? (
          <WelcomeCard />
        ) : (
          <EmptyState title="Nothing scheduled today">
            <Link to="/habits/new" className="btn btn-primary" style={{ marginTop: 10 }}>
              Create a habit
            </Link>
          </EmptyState>
        )
      ) : (
        today.data.items.map((item) => (
          <Card key={item.habit.id} data-testid="checkin-card">
            <div className="row-between">
              <Link to={`/habits/${item.habit.id}`} className="card-title link">
                {item.habit.name}
              </Link>
              <span className="row">
                {item.habit.isPrivate && !item.habit.masked ? <Badge>Private</Badge> : null}
                <Badge tone={KIND_TONE[item.habit.kind]}>{KIND_LABEL[item.habit.kind]}</Badge>
              </span>
            </div>
            {item.habit.sentence ? <p className="rule-text">{item.habit.sentence}</p> : null}
            <CheckinControls habit={item.habit} entries={item.entries} />
            {item.habit.kind === "quit" ? <QuickReset habit={item.habit} activeSession={today.data?.activeResets.find((r) => r.habit.id === item.habit.id)?.session ?? null} /> : null}
            <div className="muted" style={{ marginTop: 8 }}>
              {streakText(item.habit)}
            </div>
          </Card>
        ))
      )}

      {today.data ? (
        <>
          <div className="section">
            <span>Main Commitment</span>
            <Link to="/plan" className="link muted">
              Plan ›
            </Link>
          </div>
          <MainCommitmentCard date={today.data.date} main={today.data.mainCommitment} />
          {today.data.dueTasks.length > 0 ? <DueTasks tasks={today.data.dueTasks} date={today.data.date} /> : null}
          <div className="section">
            <span>Next block</span>
            <span>{today.data.blocksLeft > 0 ? `${today.data.blocksLeft} left today` : ""}</span>
          </div>
          <NextBlockCard block={today.data.nextBlock} nowMinute={today.data.nowMinute} />
          <DayClose data={today.data} onJournal={goToJournal} journalBusy={openJournal.isPending} />
          <p className="muted" style={{ textAlign: "center", marginTop: 18 }}>
            <Link to="/review" className="link">
              Weekly review ›
            </Link>
          </p>
        </>
      ) : null}
    </>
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

/** Honest end-of-day view: what is still open. Nothing is ever filled in automatically. */
function DayClose({ data, onJournal, journalBusy }: { data: TodayDto; onJournal: () => void; journalBusy: boolean }) {
  const pending = data.items.filter((i) => i.habit.current?.state === "pending");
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
            {data.blocksLeft > 0 ? (
              <li>
                {data.blocksLeft} block{data.blocksLeft === 1 ? "" : "s"} not finished
              </li>
            ) : null}
            {due > 0 ? (
              <li>
                {due} task{due === 1 ? "" : "s"} due today or overdue
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Everything scheduled today has a check-in.
          </p>
        )}
        {data.journalNoteId === null ? (
          <p className="muted row" style={{ margin: "8px 0 0" }}>
            No note for today yet.
            <Button size="sm" variant="ghost" disabled={journalBusy} onClick={onJournal}>
              Write one
            </Button>
          </p>
        ) : null}
        <p className="muted" style={{ margin: "8px 0 0" }}>
          A day without a check-in stays “not logged” – it never counts as done, and nothing is filled in for you.
        </p>
      </Card>
    </>
  );
}

/** Tasks due today or overdue – ticking one here is the same honest action as in Plan. */
function DueTasks({ tasks, date }: { tasks: TaskDto[]; date: string }) {
  const update = useUpdateTask();
  return (
    <Card data-testid="due-tasks">
      <div className="row-between">
        <span className="card-title">Due</span>
        <Link to="/plan" className="link muted">
          Plan ›
        </Link>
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
          </li>
        ))}
      </ul>
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
    </Card>
  );
}

function MainCommitmentCard({ date, main }: { date: string; main: DayPlanDto | null }) {
  const action = useMainAction();
  if (!main) {
    return (
      <EmptyState title="Nothing committed">
        <Link to="/plan" className="btn btn-sm" style={{ marginTop: 8 }}>
          Choose one thing for today
        </Link>
      </EmptyState>
    );
  }
  return (
    <Card data-testid="main-commitment">
      <div className="row-between">
        <div>
          <div className={`card-title ${main.completedAt ? "done" : ""}`}>{main.title}</div>
          <div className="muted">{main.completedAt ? "Done" : main.mainTask ? "Task" : "Commitment"}</div>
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

function NextBlockCard({ block, nowMinute }: { block: BlockDto | null; nowMinute: number }) {
  const update = useUpdateBlock();
  if (!block) {
    return (
      <EmptyState title="No block planned">
        <Link to="/plan" className="btn btn-sm" style={{ marginTop: 8 }}>
          Plan a block
        </Link>
      </EmptyState>
    );
  }
  const running = block.status === "started" || (block.startMinute <= nowMinute && nowMinute < block.startMinute + block.durationMin);
  return (
    <Card data-testid="next-block">
      <div className="time">
        {rangeText(block.startMinute, block.durationMin)} · {block.durationMin} min{running ? " · now" : ""}
      </div>
      <div className="card-title" style={{ marginTop: 2 }}>
        {block.title}
      </div>
      <div className="muted">
        {block.habit ? (
          <>
            linked to habit{" "}
            <Link to={`/habits/${block.habit.id}`} className="link">
              {block.habit.name}
            </Link>
          </>
        ) : null}
        {block.task ? `${block.habit ? " · " : ""}task: ${block.task.title}` : null}
        {block.note ? ` · ${block.note}` : null}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        {block.status === "planned" ? (
          <Button variant="primary" onClick={() => update.mutate({ id: block.id, patch: { status: "started" } })}>
            Start block
          </Button>
        ) : null}
        <Button onClick={() => update.mutate({ id: block.id, patch: { status: "done" } })}>Done</Button>
        <Button variant="ghost" onClick={() => update.mutate({ id: block.id, patch: { status: "skipped" } })}>
          Skip
        </Button>
      </div>
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
    </Card>
  );
}

/** An explicitly started reset plan sits above the check-ins. Masked habits show only their label. */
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
