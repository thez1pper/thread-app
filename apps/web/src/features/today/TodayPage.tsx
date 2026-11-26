import { Link } from "react-router";
import { useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Badge, Banner, Button, Card, EmptyState, PageHead } from "../../design/components";
import { CheckinControls } from "../habits/CheckinControls";
import { formatDate, KIND_LABEL, KIND_TONE, streakText } from "../habits/format";

export function TodayPage() {
  const today = useToday();
  const date = today.data?.date;

  return (
    <>
      <PageHead title="Today" sub={date ? formatDate(date, { weekday: "long", month: "long", day: "numeric" }) : undefined} />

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
          <Card key={item.habit.id}>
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

      <div className="section">
        <span>Main Commitment</span>
      </div>
      <EmptyState title="Nothing committed">Planning arrives in phase 4.</EmptyState>
      <div className="section">
        <span>Next block</span>
      </div>
      <EmptyState title="No block planned">Planning arrives in phase 4.</EmptyState>
    </>
  );
}
