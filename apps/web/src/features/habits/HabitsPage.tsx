import type { HabitDto, HabitKind } from "@thread/core";
import { Link } from "react-router";
import { useHabits } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Badge, Banner, Button, EmptyState, PageHead } from "../../design/components";
import { KIND_LABEL, KIND_TONE, STATE_LABEL, streakText } from "./format";

const ORDER: HabitKind[] = ["build", "reduce", "quit"];

export function HabitsPage() {
  const habits = useHabits();
  const groups = ORDER.map((kind) => ({ kind, items: (habits.data ?? []).filter((h) => h.kind === kind) })).filter((g) => g.items.length > 0);

  return (
    <>
      <PageHead
        title="Habits"
        sub={habits.data ? `${habits.data.length} active` : undefined}
        right={
          <Link to="/habits/new" className="btn btn-primary">
            + New habit
          </Link>
        }
      />
      {habits.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : habits.isError ? (
        <Banner tone="danger">
          {describeError(habits.error)}
          <Button size="sm" onClick={() => void habits.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : groups.length === 0 ? (
        <EmptyState title="No habits yet">Set a rule you can read in one sentence. Build something, reduce something, or quit something.</EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.kind}>
            <div className="section">
              <span>{KIND_LABEL[g.kind]}</span>
              <span>{g.items.length}</span>
            </div>
            {g.items.map((h) => (
              <HabitCard key={h.id} habit={h} />
            ))}
          </section>
        ))
      )}
    </>
  );
}

function HabitCard({ habit }: { habit: HabitDto }) {
  const state = habit.current?.state;
  return (
    <Link to={`/habits/${habit.id}`} className="glass card card-link">
      <div className="row-between">
        <h2 className="card-title">{habit.name}</h2>
        <span className="row">
          {habit.isPrivate ? <Badge>Private</Badge> : null}
          <Badge tone={KIND_TONE[habit.kind]}>{KIND_LABEL[habit.kind]}</Badge>
        </span>
      </div>
      {habit.sentence ? <p className="rule-text">{habit.sentence}</p> : <p className="muted">Details on the habit page.</p>}
      <div className="row-between">
        <span className="muted">{streakText(habit)}</span>
        <span className={`badge ${state ? `state-badge-${state}` : ""}`}>{state ? `Today: ${STATE_LABEL[state]}` : "Not scheduled today"}</span>
      </div>
    </Link>
  );
}
