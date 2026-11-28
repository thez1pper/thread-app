import { addDays, weekdayOf, type HabitPatternDto, type Pattern } from "@thread/core";
import { useNavigate } from "react-router";
import { describeError } from "../../api/hooks";
import { useCreateBlock, useDeleteBlock } from "../../api/planner";
import { useSetReminder } from "../../api/push";
import { Banner, Button, Card, Row, useToast } from "../../design/components";
import { formatDate } from "./format";

/** Next date (strictly after today) that falls on `weekday`. */
function nextWeekday(today: string, weekday: number): string {
  const ahead = (weekday - weekdayOf(today) + 7) % 7 || 7;
  return addDays(today, ahead);
}

/**
 * Patterns as sentences with a denominator (Phase E). Each one carries exactly one one-tap suggestion:
 * a block on the weekday in question, a daily reminder before the window, or a rule change from the next period.
 * The suggestion creates one object and can be undone from the toast; nothing is changed about the record.
 */
export function Patterns({ patterns, today, compact = false }: { patterns: HabitPatternDto[]; today: string; compact?: boolean }) {
  const navigate = useNavigate();
  const toast = useToast();
  const createBlock = useCreateBlock();
  const deleteBlock = useDeleteBlock();
  const setReminder = useSetReminder();
  if (patterns.length === 0) return null;

  const apply = async (item: HabitPatternDto) => {
    const s: Pattern["suggestion"] = item.pattern.suggestion;
    if (s.kind === "block") {
      const date = nextWeekday(today, s.weekday);
      const block = await createBlock.mutateAsync({ localDate: date, startMinute: s.startMinute, durationMin: 30, title: item.habitName.slice(0, 120), habitId: item.habitId, taskId: null, note: null });
      toast.show({ message: `Block added for ${formatDate(date, { weekday: "long" })}.`, undo: () => deleteBlock.mutateAsync(block.id).then(() => undefined) });
      return;
    }
    if (s.kind === "reminder") {
      await setReminder.mutateAsync(s.minute);
      toast.show({ message: "Daily reminder set.", undo: () => setReminder.mutateAsync(null).then(() => undefined) });
      return;
    }
    void navigate(`/habits/${item.habitId}?editRule=1`);
  };
  const busy = createBlock.isPending || setReminder.isPending;
  const error = createBlock.error ?? setReminder.error;

  return (
    <>
      {!compact ? (
        <div className="section">
          <span>Patterns</span>
          <span>sentences, not scores</span>
        </div>
      ) : null}
      <Card level="quiet" data-testid="patterns">
        <ul className="rows">
          {patterns.map((item) => (
            <Row
              as="li"
              key={`${item.habitId}-${item.pattern.id}`}
              kind="record"
              trailing={
                <Button size="dense" disabled={busy} onClick={() => void apply(item)}>
                  {item.pattern.suggestion.label}
                </Button>
              }
            >
              <div className="row-title">
                {compact ? `${item.habitName}: ` : ""}
                {item.pattern.sentence}
              </div>
              <div className="row-meta">
                {item.pattern.numerator} of {item.pattern.denominator} · one suggestion, undo from the toast
              </div>
            </Row>
          ))}
        </ul>
        {error ? <Banner tone="warn">{describeError(error)}</Banner> : null}
      </Card>
    </>
  );
}
