import type { ActiveResetDto, BlockDto, DayPlanDto } from "@thread/core";
import { Link, useNavigate } from "react-router";
import { useEndReset, useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { useMainAction, useOpenDayNote, useUpdateBlock } from "../../api/planner";
import { Badge, Banner, Button, Card, EmptyState, PageHead } from "../../design/components";
import { CheckinControls } from "../habits/CheckinControls";
import { formatDate, KIND_LABEL, KIND_TONE, streakText } from "../habits/format";
import { rangeText } from "../plan/format";

export function TodayPage() {
  const today = useToday();
  const date = today.data?.date;
  const openJournal = useOpenDayNote();
  const navigate = useNavigate();

  return (
    <>
      <PageHead
        title="Today"
        sub={date ? formatDate(date, { weekday: "long", month: "long", day: "numeric" }) : undefined}
        right={
          today.data ? (
            <Button
              size="sm"
              disabled={openJournal.isPending}
              onClick={() =>
                today.data?.journalNoteId
                  ? void navigate(`/notebook/${today.data.journalNoteId}`)
                  : openJournal.mutate(today.data!.date, { onSuccess: (n) => void navigate(`/notebook/${n.id}`) })
              }
            >
              {today.data.journalNoteId ? "Today's note" : "+ Today's note"}
            </Button>
          ) : undefined
        }
      />

      {today.data?.activeResets.map((r) => <ActiveResetBanner key={r.session.id} reset={r} />)}

      <div className="section">
        <span>Check-ins</span>
        <span>{today.data ? `${today.data.items.filter((i) => i.habit.current && i.habit.current.state !== "pending").length} of ${today.data.items.length} done` : ""}</span>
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
        <EmptyState title="Nothing scheduled today">
          <Link to="/habits/new" className="btn btn-primary" style={{ marginTop: 10 }}>
            Create a habit
          </Link>
        </EmptyState>
      ) : (
        today.data.items.map((item) => (
          <Card key={item.habit.id} data-testid="checkin-card">
            <div className="row-between">
              <Link to={`/habits/${item.habit.id}`} className="card-title link">
                {item.habit.name}
              </Link>
              <span className="row">
                {item.habit.isPrivate ? <Badge>Private</Badge> : null}
                <Badge tone={KIND_TONE[item.habit.kind]}>{KIND_LABEL[item.habit.kind]}</Badge>
              </span>
            </div>
            {item.habit.sentence ? <p className="rule-text">{item.habit.sentence}</p> : null}
            <CheckinControls habit={item.habit} entries={item.entries} />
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
          <div className="section">
            <span>Next block</span>
            <span>{today.data.blocksLeft > 0 ? `${today.data.blocksLeft} left today` : ""}</span>
          </div>
          <NextBlockCard block={today.data.nextBlock} nowMinute={today.data.nowMinute} />
        </>
      ) : null}
    </>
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
