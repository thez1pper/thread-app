import { addDays, type ActiveResetDto, type BlockDto, type DayPlanDto, type PeriodResult, type TaskDto, type TodayDto, type TodayItemDto } from "@thread/core";
import { Fragment, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useEndReset, useHabits, useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { useDayAction, useMainAction, useOpenDayNote, useUpdateBlock, useUpdateTask, useWeek } from "../../api/planner";
import { Badge, Banner, Button, ButtonLink, Card, Checkbox, Disclosure, EmptyState, PageHead, Row, FlexRow } from "../../design/components";
import { CheckinControls } from "../habits/CheckinControls";
import { formatDate, KIND_LABEL, progressText, streakText } from "../habits/format";
import { QuickReset } from "../habits/QuickReset";
import { formatMinute } from "../plan/format";
import { CloseDay } from "./CloseDay";
import { MorningPass, morningPassState } from "./MorningPass";

/**
 * Today = do and check in. One timeline (blocks, due tasks and the habits to check in), then "Still open".
 * Exactly one control on the page is primary: the running block's action, otherwise the first open check-in –
 * unless a ritual (morning pass, close the day) is open, which then owns the primary.
 * Nothing here is ever filled in automatically.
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
          <Button size="dense" onClick={() => void today.refetch()}>
            Try again
          </Button>
        </Banner>
      ) : (
        <TodayBody key={today.data.date} data={today.data} noHabitsAtAll={noHabitsAtAll} onJournal={goToJournal} journalBusy={openJournal.isPending} />
      )}
    </>
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

type Primary = { kind: "block"; id: string } | { kind: "habit"; id: string } | null;

/** The one action that gets primary emphasis: a block running right now, otherwise the first open check-in. */
export function choosePrimary(data: TodayDto, pending: TodayItemDto[]): Primary {
  const now = data.nowMinute;
  const current = data.blocks.find((b) => (b.status === "planned" || b.status === "started") && b.startMinute <= now && now < b.startMinute + b.durationMin);
  if (current) return { kind: "block", id: current.id };
  if (pending[0]) return { kind: "habit", id: pending[0].habit.id };
  return null;
}

function TodayBody({ data, noHabitsAtAll, onJournal, journalBusy }: { data: TodayDto; noHabitsAtAll: boolean; onJournal: () => void; journalBusy: boolean }) {
  const [passDismissed, setPassDismissed] = useState(false);
  const [closing, setClosing] = useState(false);
  // The habit flagged as hard today comes first among the open check-ins.
  const pending = data.items.filter((i) => i.habit.current?.state === "pending").sort((a, b) => (a.habit.id === data.hardHabitId ? -1 : b.habit.id === data.hardHabitId ? 1 : 0));
  const done = data.items.filter((i) => i.habit.current !== null && i.habit.current.state !== "pending");
  const showPass = !passDismissed && !noHabitsAtAll && data.dayClosedAt === null && morningPassState(data.date) === null;
  const ritualOpen = showPass || closing;
  const primary = ritualOpen ? null : choosePrimary(data, pending);
  const summary = [plural(data.blocks.length, "block"), `${plural(pending.length, "habit")} to check in`, data.dueTasks.length > 0 ? `${data.dueTasks.length} due` : null].filter(Boolean).join(" · ");

  return (
    <>
      <p className="muted today-summary">{summary}</p>
      {data.activeResets.map((r) => (
        <ActiveResetBanner key={r.session.id} reset={r} />
      ))}
      {showPass ? <MorningPass data={data} pending={pending.map((i) => i.habit)} onFinished={() => setPassDismissed(true)} /> : null}
      <div className="today-grid">
        <section className="today-agenda" aria-labelledby="agenda-title">
          <div className="section">
            <span id="agenda-title">Your day</span>
            <Link to="/plan" className="link">
              Plan ›
            </Link>
          </div>
          <Agenda data={data} pending={pending} done={done} primary={primary} noHabitsAtAll={noHabitsAtAll} />
        </section>

        <section className="today-close">
          <StillOpen data={data} pending={pending} onJournal={onJournal} journalBusy={journalBusy} closing={closing} onStartClose={() => setClosing(true)} onCancelClose={() => setClosing(false)} />
          <div className="actions center">
            <ButtonLink to="/review" variant="ghost">
              Weekly review ›
            </ButtonLink>
          </div>
        </section>
      </div>
    </>
  );
}

// ---- Your day: one timeline -------------------------------------------------------------------------

function Agenda({ data, pending, done, primary, noHabitsAtAll }: { data: TodayDto; pending: TodayItemDto[]; done: TodayItemDto[]; primary: Primary; noHabitsAtAll: boolean }) {
  const { blocks, nowMinute, mainCommitment, dueTasks, date } = data;
  // A block linked to a habit says whether the habit itself was checked in: finishing a block is never a check-in.
  const habitState = new Map(data.items.map((i) => [i.habit.id, i.habit.current?.state ?? null] as const));
  const earlier = blocks.filter((b) => b.status === "done" || b.status === "skipped");
  const open = blocks.filter((b) => b.status === "planned" || b.status === "started");
  const firstUpcoming = open.findIndex((b) => b.startMinute + b.durationMin > nowMinute);
  const next = open.find((b) => b.status === "started" && b.startMinute + b.durationMin > nowMinute) ?? open.find((b) => b.status === "planned" && b.startMinute + b.durationMin > nowMinute) ?? null;
  // The time window of a habit today is the block linked to it.
  const windowOf = new Map<string, BlockDto>();
  for (const b of blocks) if (b.habitId && !windowOf.has(b.habitId)) windowOf.set(b.habitId, b);
  const nothingAtAll = open.length === 0 && earlier.length === 0 && dueTasks.length === 0 && data.items.length === 0;

  return (
    <div className="agenda">
      <MainCommitmentCard date={date} main={mainCommitment} />
      {earlier.length > 0 ? (
        <Disclosure compact summary={`Earlier today (${earlier.length})`} data-testid="earlier-today" className="done-list">
          {earlier.map((b) => (
            <div key={b.id} className="earlier-block" data-testid="earlier-block">
              <span className="slot-time">{formatMinute(b.startMinute)}</span>
              <span className="slot-title">{b.title}</span>
              <Badge tone={b.status === "done" ? "met" : "neutral"}>{b.status}</Badge>
            </div>
          ))}
        </Disclosure>
      ) : null}
      {open.length === 0 && !nothingAtAll ? (
        <EmptyState title="No blocks planned yet" action={{ label: "Plan a block", to: "/plan?open=1" }} actionVariant="secondary">
          Choose one thing to focus on, then add time if it helps.
        </EmptyState>
      ) : null}
      {open.map((b, i) => (
        <Fragment key={b.id}>
          {i === firstUpcoming ? <NowLine /> : null}
          <AgendaSlot block={b} nowMinute={nowMinute} isNext={next?.id === b.id} habitState={b.habitId ? (habitState.get(b.habitId) ?? null) : null} emphasis={primary?.kind === "block" && primary.id === b.id ? "primary" : "normal"} />
        </Fragment>
      ))}
      {open.length > 0 && firstUpcoming === -1 ? <NowLine /> : null}
      <Anytime tasks={dueTasks} pending={pending} done={done} date={date} activeResets={data.activeResets} primary={primary} windows={windowOf} hardHabitId={data.hardHabitId} noHabitsAtAll={noHabitsAtAll} />
      {open.length > 0 ? (
        <div className="actions center">
          <ButtonLink to="/plan?open=1" variant="ghost">
            + Add block
          </ButtonLink>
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
  if (!main || (!main.mainTaskId && !main.mainText)) {
    return (
      <p className="muted quiet-line" data-testid="main-commitment">
        No main commitment yet.{" "}
        <Link to="/plan" className="link">
          Choose one thing ›
        </Link>
      </p>
    );
  }
  const open = main.completedAt === null;
  return (
    <Card level={open ? "hero" : "quiet"} className="pin" data-testid="main-commitment">
      <Row kind="action" trailing={open ? <Button size="dense" onClick={() => action.mutate({ date, action: "complete" })}>Done</Button> : <Button size="dense" variant="ghost" onClick={() => action.mutate({ date, action: "reopen" })}>Reopen</Button>}>
        <div className="row-meta">Main commitment{open ? "" : " · done"}{main.mainTask ? " · task" : ""}</div>
        <div className={`card-title ${open ? "" : "done"}`}>{main.title}</div>
      </Row>
      {action.isError ? <Banner tone="warn">{describeError(action.error)}</Banner> : null}
    </Card>
  );
}

const STATUS_TONE: Record<string, "neutral" | "active" | "met" | "warn"> = { planned: "neutral", next: "neutral", now: "active", started: "active", done: "met", skipped: "neutral", "time is up": "warn", "not started": "neutral" };

function AgendaSlot({ block, nowMinute, isNext, habitState, emphasis }: { block: BlockDto; nowMinute: number; isNext: boolean; habitState: PeriodResult["state"] | null; emphasis: "primary" | "normal" }) {
  const update = useUpdateBlock();
  const end = block.startMinute + block.durationMin;
  // A started block whose time is over waits for an honest verdict: done or skipped – it is never closed automatically.
  const overran = block.status === "started" && end <= nowMinute;
  const running = !overran && (block.status === "started" || (block.status === "planned" && block.startMinute <= nowMinute && nowMinute < end));
  const badge = overran ? "time is up" : running ? "now" : isNext ? "next" : end <= nowMinute ? "not started" : "planned";
  const mainVariant = emphasis === "primary" ? "primary" : "secondary";
  return (
    <Card level="quiet" className={`slot ${block.status}${running ? " now" : ""}`} data-testid="agenda-block">
      <div className="slot-time">
        {formatMinute(block.startMinute)} <small>– {formatMinute(Math.min(1439, end))}</small>
      </div>
      <div>
        <FlexRow className="row-between">
          <span className="slot-title">{block.title}</span>
          <Badge tone={STATUS_TONE[badge] ?? "neutral"}>{badge}</Badge>
        </FlexRow>
        <div className="muted relation">
          <Badge>block</Badge> from Plan
          {block.habit ? (
            <>
              {" · rule: "}
              <Link to={`/habits/${block.habit.id}`} className="link">
                {block.habit.name}
              </Link>
              {habitState === "met" || habitState === "met_full" ? " · checked in ✓" : " · check in separately"}
            </>
          ) : null}
          {block.task ? ` · task: ${block.task.title} · finish this` : null}
          {block.note ? ` · ${block.note}` : null}
        </div>
        {overran ? <p className="muted body" style={{ margin: "var(--sp-8) 0 0" }}>Time is up. Done? Only your tap records it{block.habit ? "; the habit check-in stays separate" : ""}.</p> : null}
        <FlexRow className="row wrap" style={{ marginTop: "var(--sp-8)" }}>
          {block.status === "planned" ? (
            <Button size="dense" variant={mainVariant} onClick={() => update.mutate({ id: block.id, patch: { status: "started" } })}>
              Start
            </Button>
          ) : null}
          <Button size="dense" variant={block.status === "started" ? mainVariant : "ghost"} onClick={() => update.mutate({ id: block.id, patch: { status: "done" } })}>
            Done
          </Button>
          <Button size="dense" variant="ghost" onClick={() => update.mutate({ id: block.id, patch: { status: "skipped" } })}>
            Skip
          </Button>
        </FlexRow>
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      </div>
    </Card>
  );
}

/**
 * Everything without a fixed time: first the tasks due today or overdue, then the habits to check in (their window,
 * if a block exists, is named; the one flagged "hard today" leads). Ticking is the same honest action as in Plan;
 * "Plan" gives a task a slot. Order per D82: tasks before habits.
 */
function Anytime({ tasks, pending, done, date, activeResets, primary, windows, hardHabitId, noHabitsAtAll }: { tasks: TaskDto[]; pending: TodayItemDto[]; done: TodayItemDto[]; date: string; activeResets: ActiveResetDto[]; primary: Primary; windows: Map<string, BlockDto>; hardHabitId: string | null; noHabitsAtAll: boolean }) {
  const update = useUpdateTask();
  const navigate = useNavigate();
  const sessionFor = (id: string) => activeResets.find((r) => r.habit.id === id)?.session ?? null;
  if (noHabitsAtAll && tasks.length === 0) return <WelcomeCard />;
  if (pending.length === 0 && done.length === 0 && tasks.length === 0) {
    return <EmptyState title="No habits are due today." action={{ label: "Habits", to: "/habits" }} actionVariant="secondary" />;
  }
  return (
    <>
      <div className="section">
        <span>Anytime today</span>
        <span>{pending.length > 0 ? `${pending.length} to check in` : "all habits have a check-in"}</span>
      </div>
      <Card data-testid="anytime">
        {tasks.length > 0 || pending.length > 0 ? (
          <ul className="rows">
            {tasks.map((t) => (
              <Row
                as="li"
                key={t.id}
                kind="action"
                leading={<Checkbox checked={false} disabled={update.isPending} onChange={() => update.mutate({ id: t.id, patch: { status: "done" } })} aria-label={`Done: ${t.title}`} />}
                trailing={
                  <Button size="dense" variant="ghost" aria-label={`Plan a block for: ${t.title}`} onClick={() => void navigate(`/plan?date=${date}&open=1&task=${t.id}&title=${encodeURIComponent(t.title.slice(0, 120))}`)}>
                    Plan
                  </Button>
                }
              >
                <div className="row-title">{t.title}</div>
                <div className="row-meta">
                  <Badge>task</Badge> from Plan{t.noteId ? " · from note" : ""}{t.habitId ? " · linked to a habit" : ""}
                  {" · "}
                  {t.dueDate && t.dueDate < date ? <Badge tone="warn">overdue · {formatDate(t.dueDate, { month: "short", day: "numeric" })}</Badge> : <Badge>due today</Badge>}
                </div>
              </Row>
            ))}
            {pending.map((item) => (
              <HabitRow key={item.habit.id} item={item} window={windows.get(item.habit.id) ?? null} hard={item.habit.id === hardHabitId} activeSession={sessionFor(item.habit.id)} emphasis={primary?.kind === "habit" && primary.id === item.habit.id ? "primary" : "secondary"} />
            ))}
          </ul>
        ) : null}
        {pending.length === 0 && done.length > 0 ? (
          <p className="muted body" style={{ margin: 0 }}>
            All habits due today have a check-in.
          </p>
        ) : null}
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
        {done.length > 0 ? (
          <Disclosure compact summary={`Done today (${done.length})`} className="done-list">
            <ul className="rows">
              {done.map((item) => (
                <HabitRow key={item.habit.id} item={item} window={windows.get(item.habit.id) ?? null} hard={item.habit.id === hardHabitId} activeSession={sessionFor(item.habit.id)} emphasis="secondary" />
              ))}
            </ul>
          </Disclosure>
        ) : null}
      </Card>
    </>
  );
}

function HabitRow({ item, window, hard, activeSession, emphasis }: { item: TodayItemDto; window: BlockDto | null; hard: boolean; activeSession: ActiveResetDto["session"] | null; emphasis: "primary" | "secondary" }) {
  const h = item.habit;
  return (
    <Row
      as="li"
      kind="action"
      className={`habit-row${emphasis === "primary" ? " primary" : ""}`}
      data-testid="habit-row"
      trailing={
        <div className="habit-actions">
          <CheckinControls habit={h} entries={item.entries} compact emphasis={emphasis} />
          {h.kind === "quit" ? <QuickReset habit={h} activeSession={activeSession} compact /> : null}
        </div>
      }
    >
      <FlexRow className="row wrap" style={{ gap: "var(--sp-4) var(--sp-8)" }}>
        <Link to={`/habits/${h.id}`} className="row-title link">
          {h.name}
        </Link>
        {hard ? <Badge tone="warn">hard today</Badge> : null}
        {h.isPrivate && !h.masked ? <Badge tone="private">Private</Badge> : null}
      </FlexRow>
      <div className={`row-meta state state-${h.current?.state ?? "pending"}`}>
        {h.current ? progressText(h.current) : ""} <span className="muted">· {streakText(h)}</span>
      </div>
      <div className="row-meta">
        <Badge>rule</Badge> {KIND_LABEL[h.kind]}
        {window ? ` · window ${formatMinute(window.startMinute)}–${formatMinute(Math.min(1439, window.startMinute + window.durationMin))}` : " · no block today"}
      </div>
    </Row>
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
      <div className="actions start">
        <ButtonLink to="/habits/new" variant="primary">
          Create your first habit
        </ButtonLink>
        <ButtonLink to="/notebook" variant="ghost">
          Start with a note
        </ButtonLink>
      </div>
    </Card>
  );
}

// ---- Still open (the evening) ------------------------------------------------------------------------

/** What has no recorded outcome yet, the day note, and the way to close the day. Nothing here is resolved for you. */
function StillOpen({ data, pending, onJournal, journalBusy, closing, onStartClose, onCancelClose }: { data: TodayDto; pending: TodayItemDto[]; onJournal: () => void; journalBusy: boolean; closing: boolean; onStartClose: () => void; onCancelClose: () => void }) {
  const dayAction = useDayAction();
  const unconfirmed = new Set(data.items.filter((i) => i.habit.current?.progress.kind === "reduce" && i.habit.current.progress.confirmedTotal === null && i.habit.current.progress.eventsTotal > 0).map((i) => i.habit.id));
  const main = data.mainCommitment;
  const closed = data.dayClosedAt !== null;
  const rows: ReactNode[] = [];
  for (const i of pending) {
    rows.push(
      <Row key={`h-${i.habit.id}`} kind="action">
        <b>{i.habit.name}</b> – not checked in{closed ? " · stays not logged" : " yet"}{unconfirmed.has(i.habit.id) ? " (events recorded, total unconfirmed)" : ""}
      </Row>,
    );
  }
  if (main !== null && (main.mainTaskId || main.mainText) && main.completedAt === null) rows.push(<Row key="main" kind="action">Main commitment still open: {main.title}</Row>);
  if (data.blocksLeft > 0) rows.push(<Row key="blocks" kind="action">{plural(data.blocksLeft, "block")} not finished</Row>);
  if (data.dueTasks.length > 0) rows.push(<Row key="due" kind="action">{plural(data.dueTasks.length, "task")} due today or overdue</Row>);
  if (data.yesterdayUnlogged.length === 1) {
    const h = data.yesterdayUnlogged[0]!;
    rows.push(
      <Row key="yesterday" kind="action" trailing={<ButtonLink to={`/habits/${h.habitId}`} size="dense" variant="ghost">Log a past day</ButtonLink>}>
        Yesterday: <b>{h.name}</b> has no check-in.
      </Row>,
    );
  } else if (data.yesterdayUnlogged.length > 1) {
    rows.push(
      <Row key="yesterday" kind="action" trailing={<ButtonLink to="/habits" size="dense" variant="ghost">Habits</ButtonLink>}>
        Yesterday: {data.yesterdayUnlogged.length} habits without a check-in.
      </Row>,
    );
  }
  for (const p of data.pausesEnding) {
    rows.push(
      <Row key={`pause-${p.habitId}`} kind="action" trailing={<ButtonLink to={`/habits/${p.habitId}`} size="dense" variant="ghost">Open</ButtonLink>}>
        Pause for <b>{p.name}</b> ends {p.until === data.date ? "today" : formatDate(p.until, { weekday: "long" })}.
      </Row>,
    );
  }
  if (data.reviewNudge) {
    rows.push(
      <Row key="review" kind="action" trailing={<ButtonLink to={`/review?week=${data.reviewNudge.weekStart}`} size="dense">Review last week</ButtonLink>}>
        Last week has no review yet.
      </Row>,
    );
  }
  const openCount = rows.length;
  rows.push(
    <Row key="journal" kind="action" trailing={<Button size="dense" variant="ghost" disabled={journalBusy} onClick={onJournal}>{data.journalNoteId === null ? "Write one" : "Open"}</Button>}>
      {data.journalNoteId === null ? "No note for today yet." : "Today's note"}
    </Row>,
  );

  return (
    <>
      <div className="section">
        <span>{closed ? "Day closed." : "Still open"}</span>
        <span>{closed ? `at ${new Date(data.dayClosedAt!).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })}` : openCount === 0 ? "all clear" : ""}</span>
      </div>
      <Card data-testid="still-open">
        {closing ? (
          <CloseDay data={data} pending={pending} onCancel={onCancelClose} />
        ) : (
          <>
            {openCount === 0 ? (
              <p className="muted body" style={{ margin: "0 0 var(--sp-4)" }}>
                {closed ? "Nothing stayed open." : "Nothing is waiting for a check-in."}
              </p>
            ) : closed ? (
              <p className="muted body" style={{ margin: "0 0 var(--sp-4)" }}>
                What stayed open when you closed the day:
              </p>
            ) : null}
            {rows}
            {closed ? <Tomorrow date={data.date} /> : null}
            {dayAction.isError ? <Banner tone="warn">{describeError(dayAction.error)}</Banner> : null}
            <div className="actions start">
              {closed ? (
                <Button size="dense" variant="ghost" disabled={dayAction.isPending} onClick={() => dayAction.mutate({ date: data.date, action: "reopen" })}>
                  Reopen the day
                </Button>
              ) : (
                <Button size="dense" onClick={onStartClose} data-testid="close-day-start">
                  Close the day
                </Button>
              )}
            </div>
            <p className="muted" style={{ margin: "var(--sp-8) 0 0" }}>
              Nothing is recorded until you check in.
            </p>
          </>
        )}
      </Card>
    </>
  );
}

/** After the day is closed: a glance at tomorrow, so planning it becomes part of closing today. */
function Tomorrow({ date }: { date: string }) {
  const tomorrow = addDays(date, 1);
  const week = useWeek(tomorrow);
  const day = week.data?.days?.find((d) => d.date === tomorrow);
  if (!day) return null;
  const parts = [plural(day.blocks.planned, "block"), day.main ? `main commitment: ${day.main.title}` : "no main commitment yet", day.due > 0 ? `${plural(day.due, "task")} due` : null].filter(Boolean);
  return (
    <Row kind="action" data-testid="tomorrow" trailing={<ButtonLink to={`/plan?date=${tomorrow}`} size="dense">Plan tomorrow</ButtonLink>}>
      Tomorrow: {parts.join(" · ")}
    </Row>
  );
}

/** An explicitly started reset plan sits above everything. Masked habits show only their label. */
function ActiveResetBanner({ reset }: { reset: ActiveResetDto }) {
  const end = useEndReset();
  return (
    <Card className="reset-banner" data-testid="active-reset">
      <Row kind="action" trailing={<ButtonLink to={`/habits/${reset.habit.id}`} size="dense">Open plan</ButtonLink>}>
        <b>A reset plan is open · {reset.habit.name}</b>
      </Row>
      {reset.session.chosenAction ? (
        <p className="action" style={{ margin: "var(--sp-8) 0" }}>
          {reset.session.chosenAction}
        </p>
      ) : (
        <p className="muted body" style={{ margin: "var(--sp-8) 0" }}>
          Your chosen action is on the habit page.
        </p>
      )}
      {end.isError ? <Banner tone="warn">{describeError(end.error)}</Banner> : null}
      <FlexRow className="row wrap">
        <Button size="dense" disabled={end.isPending} onClick={() => end.mutate({ id: reset.session.id, outcome: "urge_passed" })}>
          Urge passed
        </Button>
        <Button size="dense" variant="ghost" disabled={end.isPending} onClick={() => end.mutate({ id: reset.session.id, outcome: "dismissed" })}>
          Dismiss
        </Button>
      </FlexRow>
    </Card>
  );
}
