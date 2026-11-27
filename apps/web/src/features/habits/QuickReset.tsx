import type { HabitDto, ResetSessionDto } from "@thread/core";
import { useState } from "react";
import { useNavigate } from "react-router";
import { newClientEntryId, useLogUrge, useStartReset } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button } from "../../design/components";
import { ResetSheet } from "./ResetSheet";

/**
 * In-the-moment actions on Today for quit habits: start the reset plan or log a passed urge.
 * A masked habit opens its own page instead, where the reason and the pre-chosen actions are readable.
 */
export function QuickReset({ habit, activeSession, compact = false }: { habit: HabitDto; activeSession: ResetSessionDto | null; compact?: boolean }) {
  const navigate = useNavigate();
  const start = useStartReset();
  const logUrge = useLogUrge();
  const [sheet, setSheet] = useState<ResetSessionDto | null>(null);
  const [logged, setLogged] = useState(0);

  const openReset = () => {
    if (habit.masked) {
      void navigate(`/habits/${habit.id}?reset=1`);
      return;
    }
    if (activeSession) {
      setSheet(activeSession);
      return;
    }
    start.mutate({ habitId: habit.id }, { onSuccess: (r) => setSheet(r.session) });
  };

  return (
    <div className={`quick-reset${compact ? " compact" : ""}`}>
      <div className="row wrap">
        <Button size="sm" variant="accent" disabled={start.isPending} title="Right now: your reason, a pre-chosen action, a short timer – then urge passed or not." onClick={openReset}>
          {activeSession ? "Reset plan active – open it" : "Need a reset?"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={logUrge.isPending}
          title="It is already over: record that an urge passed, without the reset flow. Not a check-in."
          onClick={() => logUrge.mutate({ clientEntryId: newClientEntryId(), habitId: habit.id, localDate: habit.today }, { onSuccess: () => setLogged((n) => n + 1) })}
        >
          {compact ? "Urge already passed?" : "Urge already passed? Log it"}
        </Button>
        {logged > 0 ? <span className="muted">logged ✓{logged > 1 ? ` ×${logged}` : ""} · not a check-in</span> : null}
      </div>
      {start.isError ? <Banner tone="warn">{describeError(start.error)}</Banner> : null}
      {sheet ? <ResetSheet habit={habit} session={sheet} onClose={() => setSheet(null)} /> : null}
    </div>
  );
}
