import { addDays, weekStartOf, type HabitKind } from "@thread/core";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { describeError, useNote, useSettings } from "../../api/hooks";
import { useCreateHabit, useToday } from "../../api/habits";
import { Badge, Banner, Button, Card, Field, PageHead } from "../../design/components";
import { DISCREET_LABEL_HINT } from "./copy";
import { formatDate, KIND_LABEL, KIND_TONE } from "./format";
import { PrivateCommitmentSetup } from "./PrivateCommitmentSetup";
import { draftToRule, emptyDraft, RuleForm, RulePreview, type RuleDraft } from "./RuleForm";
import { TEMPLATES, type HabitTemplate } from "./templates";

const KIND_HELP: Record<HabitKind, string> = {
  build: "Do something regularly: daily, on set weekdays, or a number of days per week.",
  reduce: "Stay under a limit per day or week. Counts as met only after you confirm a total at or below the limit.",
  quit: "Define the rule and what breaks it. Two honest check-ins: kept or broke.",
};

export function NewHabitPage() {
  const navigate = useNavigate();
  const create = useCreateHabit();
  const [params] = useSearchParams();
  const fromNoteId = params.get("fromNote") ?? undefined;
  // Arriving from the introduction: go back there after saving or cancelling.
  const fromWelcome = params.get("from") === "welcome";
  const cancelTo = fromWelcome ? "/welcome?step=2" : "/habits";
  const sourceNote = useNote(fromNoteId);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [privatePreset, setPrivatePreset] = useState(false);
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [displayLabel, setDisplayLabel] = useState("");
  const [touched, setTouched] = useState(false);
  // When the rule starts: today, tomorrow or the next planning week – never in the past.
  const today = useToday().data?.date ?? null;
  const weekStart = useSettings().data?.weekStart ?? 1;
  const [start, setStart] = useState<"today" | "tomorrow" | "week">("today");
  const startDates = today ? { today, tomorrow: addDays(today, 1), week: addDays(weekStartOf(today, weekStart), 7) } : null;
  const effectiveFrom = start === "today" || !startDates ? undefined : startDates[start];

  const parsed = draft ? draftToRule(draft) : null;
  const nameOk = name.trim().length > 0;
  const noteFirstLine = sourceNote.data?.body.split("\n").find((l) => l.trim())?.trim() ?? "";

  const chooseKind = (kind: HabitKind) => {
    // A note that becomes a habit seeds the rule with its first line.
    const base = emptyDraft(kind);
    if (noteFirstLine) {
      if (base.kind === "build") base.action = noteFirstLine.slice(0, 120);
      if (base.kind === "reduce") base.behavior = noteFirstLine.slice(0, 120);
      if (base.kind === "quit") base.statement = noteFirstLine.slice(0, 200);
      if (!name) setName(noteFirstLine.slice(0, 60));
    }
    setDraft(base);
    setStep(2);
  };

  const applyTemplate = (t: HabitTemplate) => {
    setDraft(t.draft);
    if (!name) setName(t.name);
    setStep(2);
  };

  const save = () => {
    if (!parsed?.rule || !nameOk) return;
    create.mutate(
      { name: name.trim(), rule: parsed.rule, isPrivate, displayLabel: isPrivate && displayLabel.trim() ? displayLabel.trim() : undefined, sourceNoteId: fromNoteId, effectiveFrom },
      { onSuccess: (habit) => void navigate(fromWelcome ? "/welcome?step=3" : `/habits/${habit.id}`, { replace: true }) },
    );
  };

  if (privatePreset) {
    return (
      <>
        <PageHead
          title="New habit"
          sub="Private commitment · a customizable personal rule, not a program"
          right={
            <Link to={cancelTo} className="btn btn-ghost">
              Cancel
            </Link>
          }
        />
        <PrivateCommitmentSetup onBack={() => setPrivatePreset(false)} />
      </>
    );
  }

  return (
    <>
      <PageHead
        title="New habit"
        sub={`Step ${step} of 3 · ${step === 1 ? "What do you want to do?" : step === 2 ? "Write one clear rule." : "Confirm what counts"}`}
        right={
          <Link to="/habits" className="btn btn-ghost">
            Cancel
          </Link>
        }
      />

      {fromNoteId && sourceNote.data ? (
        <Banner tone="info">
          From your note: “{noteFirstLine || "(empty note)"}” – the note will be linked to the new habit.
        </Banner>
      ) : null}
      {step === 1 ? (
        <>
          <div className="kind-grid">
            {(["build", "reduce", "quit"] as HabitKind[]).map((k) => (
              <button key={k} type="button" className="glass choice" onClick={() => chooseKind(k)}>
                <Badge tone={KIND_TONE[k]}>{KIND_LABEL[k]}</Badge>
                <p>{KIND_HELP[k]}</p>
              </button>
            ))}
          </div>
          <button type="button" className="glass choice choice-wide" onClick={() => setPrivatePreset(true)} style={{ marginTop: 12 }}>
            <Badge>Private commitment</Badge>
            <p>Porn-free, no masturbation, or a custom rule – tracked privately with a discreet label, a reset plan and an urge log. Optional; off unless you choose it.</p>
          </button>
          <div className="section">
            <span>Or start from an example</span>
            <span>every field stays editable</span>
          </div>
          <div className="template-grid">
            {TEMPLATES.map((t) => (
              <button key={t.id} type="button" className="glass template" onClick={() => applyTemplate(t)}>
                <span className="row-between">
                  <b>{t.title}</b>
                  <Badge tone={KIND_TONE[t.kind]}>{KIND_LABEL[t.kind]}</Badge>
                </span>
                <span className="muted">{t.hint}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}

      {step === 2 && draft ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (parsed?.rule && nameOk) setStep(3);
          }}
        >
          <Card>
            <div className="row-between" style={{ marginBottom: 12 }}>
              <Badge tone={KIND_TONE[draft.kind]}>{KIND_LABEL[draft.kind]}</Badge>
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                Change type
              </Button>
            </div>
            <Field label="Name" htmlFor="name" hint="How it appears in lists">
              <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={draft.kind === "quit" ? "Focus" : "Writing"} />
            </Field>
            <RuleForm draft={draft} onChange={setDraft} />
            <RulePreview draft={draft} />
            <details className="adv">
              <summary>Privacy</summary>
              <label className="check">
                <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /> Private habit – show only a discreet label outside its own page
              </label>
              {isPrivate ? (
                <Field label="Discreet label" htmlFor="displayLabel" hint={DISCREET_LABEL_HINT}>
                  <input id="displayLabel" className="input" value={displayLabel} onChange={(e) => setDisplayLabel(e.target.value)} placeholder="Focus" />
                </Field>
              ) : null}
            </details>
            {touched && !nameOk ? <Banner tone="warn">Give the habit a name.</Banner> : null}
            {touched && parsed && !parsed.rule ? <Banner tone="warn">{parsed.error}</Banner> : null}
            <div className="row" style={{ marginTop: 12 }}>
              <Button variant="primary" type="submit">
                Next: what counts
              </Button>
            </div>
          </Card>
        </form>
      ) : null}

      {step === 3 && draft && parsed?.rule ? (
        <Card>
          <div className="row-between">
            <h2 className="card-title">{name.trim()}</h2>
            <Badge tone={KIND_TONE[draft.kind]}>{KIND_LABEL[draft.kind]}</Badge>
          </div>
          <RulePreview draft={draft} />
          <div className="field">
            <label>Starts</label>
            <div className="seg" role="radiogroup" aria-label="Start">
              {(
                [
                  ["today", "Today"],
                  ["tomorrow", startDates ? `Tomorrow · ${formatDate(startDates.tomorrow, { weekday: "short", month: "short", day: "numeric" })}` : "Tomorrow"],
                  ["week", startDates ? `Next week · ${formatDate(startDates.week, { weekday: "short", month: "short", day: "numeric" })}` : "Next week"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={start === k} className={start === k ? "on" : ""} onClick={() => setStart(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="muted">
            The rule applies from {effectiveFrom ? formatDate(effectiveFrom, { weekday: "long", month: "long", day: "numeric" }) : "today"}; nothing is scheduled before that. You can change it later – changes
            apply from the day you make them; history keeps the old rule.
          </p>
          {create.isError ? <Banner tone="danger">Couldn't save: {describeError(create.error)}</Banner> : null}
          <div className="row">
            <Button variant="primary" onClick={save} disabled={create.isPending}>
              {create.isPending ? "Saving…" : "Save habit"}
            </Button>
            <Button variant="ghost" onClick={() => setStep(2)}>
              Back
            </Button>
          </div>
        </Card>
      ) : null}
    </>
  );
}
