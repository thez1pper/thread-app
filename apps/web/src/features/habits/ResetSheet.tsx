import type { CheckinDto, HabitDto, ResetSessionDto } from "@thread/core";
import { useEffect, useRef, useState } from "react";
import { newClientEntryId, useCheckin, useEndReset } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Banner, Button, ButtonLink, Chip, FlexRow } from "../../design/components";
import { AfterLapse } from "./AfterLapse";
import { DEFAULT_ALTERNATIVES, DEFAULT_REASON_FALLBACK, URGE_NOTE } from "./copy";

const TIMER_SECONDS = 10 * 60;

/**
 * The prewritten reset plan: reason → one pre-chosen action → other options → two honest exits.
 * Closing without a decision ends the session as "dismissed". Nothing here changes a streak.
 */
export function ResetSheet({ habit, session, onClose }: { habit: HabitDto; session: ResetSessionDto; onClose: () => void }) {
  const end = useEndReset();
  const checkin = useCheckin();
  const alternatives = habit.alternatives.length > 0 ? habit.alternatives : DEFAULT_ALTERNATIVES;
  const [action, setAction] = useState(session.chosenAction ?? alternatives[0]!);
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(TIMER_SECONDS);
  const [lapse, setLapse] = useState<CheckinDto | null>(null);
  const dismissRef = useRef<() => void>(() => {});

  const finish = (outcome: "urge_passed" | "dismissed") => {
    end.mutate(
      { id: session.id, outcome },
      {
        onSuccess: onClose,
        // A session ended elsewhere (other device) just closes the sheet.
        onError: (err) => (err instanceof Error && /already ended/i.test(err.message) ? onClose() : undefined),
      },
    );
  };
  const dismiss = () => {
    if (lapse) onClose();
    else finish("dismissed");
  };
  const logLapse = () => {
    end.mutate(
      { id: session.id, outcome: "lapse" },
      {
        onSuccess: () =>
          checkin.mutate(
            { clientEntryId: newClientEntryId(), habitId: habit.id, entryType: "quit_broke", localDate: habit.today, value: null },
            { onSuccess: (res) => setLapse(res.checkin) },
          ),
      },
    );
  };

  useEffect(() => {
    dismissRef.current = dismiss;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);

  const mm = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
  const busy = end.isPending || checkin.isPending;

  return (
    <div className="sheet-backdrop" onClick={dismiss} role="presentation">
      <div className="glass sheet" role="dialog" aria-modal="true" aria-labelledby="reset-title" onClick={(e) => e.stopPropagation()}>
        <div className="handle" />
        <h2 id="reset-title" className="sheet-title">
          Reset plan
        </h2>

        {lapse ? (
          <>
            <AfterLapse entry={lapse} alternatives={alternatives} />
            <Button variant="primary" block onClick={onClose} style={{ marginTop: "var(--sp-12)" }}>
              Done
            </Button>
          </>
        ) : (
          <>
            <div className="lbl">Your reason</div>
            <p className="quote">{habit.reason?.trim() ? `“${habit.reason.trim()}”` : DEFAULT_REASON_FALLBACK}</p>

            <div className="lbl">Your pre-chosen action</div>
            <div className="action">{action}</div>
            {!running ? (
              <Button variant="primary" block onClick={() => setRunning(true)}>
                Do it now · 10 minutes
              </Button>
            ) : (
              <div className="countdown" aria-live="polite">
                {remaining === 0 ? "Ten minutes are up. How do you feel now?" : `Keep going · ${mm}`}
              </div>
            )}

            {habit.linkedTaskId ? (
              <ButtonLink to={`/plan?task=${habit.linkedTaskId}`} block style={{ marginTop: "var(--sp-8)" }} onClick={onClose}>
                Open my linked task · work on it for five minutes
              </ButtonLink>
            ) : null}

            {alternatives.length > 1 ? (
              <>
                <div className="lbl" style={{ marginTop: "var(--sp-12)" }}>
                  Other options
                </div>
                <FlexRow className="row wrap">
                  {alternatives
                    .filter((a) => a !== action)
                    .map((a) => (
                      <Chip key={a} onClick={() => setAction(a)}>
                        {a}
                      </Chip>
                    ))}
                </FlexRow>
              </>
            ) : null}

            <p className="muted body" style={{ marginTop: "var(--sp-16)" }}>
              {URGE_NOTE}
            </p>
            {end.isError ? <Banner tone="warn">{describeError(end.error)}</Banner> : null}
            {checkin.isError ? <Banner tone="warn">Lapse not saved: {describeError(checkin.error)}</Banner> : null}
            <FlexRow className="row wrap" style={{ marginTop: "var(--sp-8)" }}>
              <Button disabled={busy} onClick={() => finish("urge_passed")}>
                Urge passed
              </Button>
              <Button variant="danger" disabled={busy} onClick={logLapse}>
                Log a lapse
              </Button>
              <Button variant="ghost" disabled={busy} onClick={dismiss}>
                Close
              </Button>
            </FlexRow>
          </>
        )}
      </div>
    </div>
  );
}
