import type { HabitDto, HabitKind } from "@thread/core";
import { useState } from "react";
import { Link } from "react-router";
import { useHabits, useUpdateHabit } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Badge, Banner, Button, Card, EmptyState, PageHead } from "../../design/components";
import { formatDate, KIND_LABEL, KIND_TONE, STATE_LABEL, streakText } from "./format";

const ORDER: HabitKind[] = ["build", "reduce", "quit"];

export function HabitsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [moving, setMoving] = useState(false);
  const habits = useHabits({ includeArchived: showArchived });
  const update = useUpdateHabit();
  const active = (habits.data ?? []).filter((h) => !h.archivedAt);
  const archived = (habits.data ?? []).filter((h) => h.archivedAt);
  const groups = ORDER.map((kind) => ({ kind, items: active.filter((h) => h.kind === kind) })).filter((g) => g.items.length > 0);

  /** Swap with the neighbour of the same kind, then renumber the whole active list so the order is explicit. */
  const move = async (habit: HabitDto, dir: -1 | 1) => {
    const sameKind = active.filter((h) => h.kind === habit.kind);
    const neighbour = sameKind[sameKind.indexOf(habit) + dir];
    if (!neighbour) return;
    const list = active.filter((h) => h.id !== habit.id);
    list.splice(list.indexOf(neighbour) + (dir === 1 ? 1 : 0), 0, habit);
    setMoving(true);
    try {
      for (const [idx, h] of list.entries()) {
        if (h.sortOrder !== idx) await update.mutateAsync({ id: h.id, patch: { sortOrder: idx } });
      }
    } catch {
      /* the mutation state shows the error below */
    } finally {
      setMoving(false);
    }
  };

  return (
    <>
      <PageHead
        title="Habits"
        sub={`Rules and their history${habits.data ? ` · ${active.length} active${showArchived ? ` · ${archived.length} archived` : ""}` : ""}`}
        right={
          <span className="row">
            {active.length > 1 ? (
              <Button size="sm" variant={reordering ? "primary" : "ghost"} onClick={() => setReordering((v) => !v)}>
                {reordering ? "Done" : "Reorder"}
              </Button>
            ) : null}
            <Link to="/habits/new" className="btn btn-primary">
              + New habit
            </Link>
          </span>
        }
      />
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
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
      ) : groups.length === 0 && !showArchived ? (
        <EmptyState title="No habits yet">Set a rule you can read in one sentence. Build something, reduce something, or quit something.</EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.kind}>
            <div className="section">
              <span>{KIND_LABEL[g.kind]}</span>
              <span>{g.items.length}</span>
            </div>
            {reordering ? (
              <Card>
                <ul className="tasks">
                  {g.items.map((h, idx) => (
                    <li key={h.id} className="task-row">
                      <span>{h.name}</span>
                      <span className="row">
                        <Button size="sm" variant="ghost" aria-label={`Move ${h.name} up`} disabled={idx === 0 || moving} onClick={() => void move(h, -1)}>
                          ↑
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Move ${h.name} down`} disabled={idx === g.items.length - 1 || moving} onClick={() => void move(h, 1)}>
                          ↓
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : (
              g.items.map((h) => <HabitCard key={h.id} habit={h} />)
            )}
          </section>
        ))
      )}
      <div className="section">
        <span>Archived</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? "Hide" : "Show"}
        </button>
      </div>
      {showArchived ? (
        archived.length === 0 ? (
          <p className="muted">Nothing archived.</p>
        ) : (
          archived.map((h) => (
            <Card key={h.id}>
              <div className="row-between">
                <Link to={`/habits/${h.id}`} className="card-title link">
                  {h.name}
                </Link>
                <span className="row">
                  <Badge tone={KIND_TONE[h.kind]}>{KIND_LABEL[h.kind]}</Badge>
                  <Button size="sm" disabled={update.isPending} onClick={() => update.mutate({ id: h.id, patch: { archived: false } })}>
                    Restore
                  </Button>
                </span>
              </div>
              <div className="muted">Archived {h.archivedAt ? new Date(h.archivedAt).toLocaleDateString("en") : ""} · history kept, no new periods since then.</div>
            </Card>
          ))
        )
      ) : null}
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
          {habit.isPrivate && !habit.masked ? <Badge>Private</Badge> : null}
          <Badge tone={KIND_TONE[habit.kind]}>{KIND_LABEL[habit.kind]}</Badge>
        </span>
      </div>
      {habit.sentence ? <p className="rule-text">{habit.sentence}</p> : <p className="muted">Details on the habit page.</p>}
      <div className="row-between">
        <span className="muted">{streakText(habit)}</span>
        <span className={`badge ${state ? `state-badge-${state}` : ""}`}>
          {habit.pausedUntil
            ? `Paused until ${formatDate(habit.pausedUntil, { month: "short", day: "numeric" })}`
            : habit.ruleEffectiveFrom > habit.today
              ? `Starts ${formatDate(habit.ruleEffectiveFrom, { weekday: "short", month: "short", day: "numeric" })}`
              : state
                ? `Today: ${STATE_LABEL[state]}`
                : "Not scheduled today"}
        </span>
      </div>
    </Link>
  );
}
