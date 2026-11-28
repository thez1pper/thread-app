import type { HabitDto, HabitKind } from "@thread/core";
import { useState } from "react";
import { useHabits, useUpdateHabit } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Badge, Banner, Button, ButtonLink, Card, CardLink, EmptyState, PageHead, Row, StatePill, FlexRow } from "../../design/components";
import { formatDate, KIND_LABEL, STATE_LABEL, streakText } from "./format";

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
          <>
            {active.length > 1 ? (
              <Button size="dense" variant="ghost" onClick={() => setReordering((v) => !v)}>
                {reordering ? "Done" : "Reorder"}
              </Button>
            ) : null}
            <ButtonLink to="/habits/new" variant="primary">
              + New habit
            </ButtonLink>
          </>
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
          <Button size="dense" onClick={() => void habits.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : groups.length === 0 && !showArchived ? (
        <EmptyState title="No habits yet" action={{ label: "Create your first habit", to: "/habits/new" }}>
          Set a rule you can read in one sentence. Build something, reduce something, or quit something.
        </EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.kind}>
            <div className="section">
              <span>{KIND_LABEL[g.kind]}</span>
              <span>{g.items.length}</span>
            </div>
            {reordering ? (
              <Card>
                <ul className="rows">
                  {g.items.map((h, idx) => (
                    <Row
                      as="li"
                      key={h.id}
                      kind="action"
                      trailing={
                        <>
                          <Button size="icon" variant="ghost" aria-label={`Move ${h.name} up`} disabled={idx === 0 || moving} onClick={() => void move(h, -1)}>
                            ↑
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Move ${h.name} down`} disabled={idx === g.items.length - 1 || moving} onClick={() => void move(h, 1)}>
                            ↓
                          </Button>
                        </>
                      }
                    >
                      {h.name}
                    </Row>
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
        <Button size="dense" variant="ghost" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? "Hide" : "Show"}
        </Button>
      </div>
      {showArchived ? (
        archived.length === 0 ? (
          <p className="muted body">Nothing archived.</p>
        ) : (
          archived.map((h) => (
            <Card key={h.id} level="quiet">
              <Row
                kind="record"
                trailing={
                  <>
                    <Badge>{KIND_LABEL[h.kind]}</Badge>
                    <Button size="dense" disabled={update.isPending} onClick={() => update.mutate({ id: h.id, patch: { archived: false } })}>
                      Restore
                    </Button>
                  </>
                }
              >
                <ButtonLink to={`/habits/${h.id}`} variant="ghost" size="dense" className="title-link">
                  {h.name}
                </ButtonLink>
                <div className="row-meta">Archived {h.archivedAt ? new Date(h.archivedAt).toLocaleDateString("en") : ""} · history kept, no new periods since then.</div>
              </Row>
            </Card>
          ))
        )
      ) : null}
    </>
  );
}

function HabitCard({ habit }: { habit: HabitDto }) {
  const state = habit.current?.state ?? null;
  const pill = habit.pausedUntil ? ("paused" as const) : habit.ruleEffectiveFrom > habit.today ? ("upcoming" as const) : state;
  const pillText = habit.pausedUntil
    ? `Paused until ${formatDate(habit.pausedUntil, { month: "short", day: "numeric" })}`
    : habit.ruleEffectiveFrom > habit.today
      ? `Starts ${formatDate(habit.ruleEffectiveFrom, { weekday: "short", month: "short", day: "numeric" })}`
      : state
        ? `Today: ${STATE_LABEL[state]}`
        : "Not scheduled today";
  return (
    <CardLink to={`/habits/${habit.id}`}>
      <FlexRow className="row-between">
        <h2 className="card-title">{habit.name}</h2>
        <span className="row">
          {habit.isPrivate && !habit.masked ? <Badge tone="private">Private</Badge> : null}
          <Badge>{KIND_LABEL[habit.kind]}</Badge>
        </span>
      </FlexRow>
      {habit.sentence ? <p className="rule-text">{habit.sentence}</p> : <p className="muted body">Details on the habit page.</p>}
      <FlexRow className="row-between">
        <span className="muted">{streakText(habit)}</span>
        <StatePill state={pill}>{pillText}</StatePill>
      </FlexRow>
    </CardLink>
  );
}
