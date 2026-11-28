import { addDays, weekStartOf, type HabitKind } from "@thread/core";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { describeError, useNote, useSettings } from "../../api/hooks";
import { useCreateHabit, useToday } from "../../api/habits";
import { Actions, Badge, Banner, Button, ButtonLink, Card, ChoiceCard, Disclosure, Field, PageHead, SegmentedControl, FlexRow, InputField } from "../../design/components";
import { DISCREET_LABEL_HINT } from "./copy";
import { formatDate, KIND_LABEL } from "./format";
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
            <ButtonLink to={cancelTo} variant="ghost">
              Cancel
            </ButtonLink>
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
          <ButtonLink to="/habits" variant="ghost">
            Cancel
          </ButtonLink>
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
              <ChoiceCard key={k} onClick={() => chooseKind(k)}>
                <Badge>{KIND_LABEL[k]}</Badge>
                <p>{KIND_HELP[k]}</p>
              </ChoiceCard>
            ))}
          </div>
          <ChoiceCard onClick={() => setPrivatePreset(true)} style={{ marginTop: "var(--sp-12)" }}>
            <Badge tone="private">Private commitment</Badge>
            <p>Porn-free, no masturbation, or a custom rule – tracked privately with a discreet label, a reset plan and an urge log. Optional; off unless you choose it.</p>
          </ChoiceCard>
          <div className="section">
            <span>Or start from an example</span>
            <span>every field stays editable</span>
          </div>
          <div className="template-grid">
            {TEMPLATES.map((t) => (
              <ChoiceCard key={t.id} compact onClick={() => applyTemplate(t)} aria-label={`Use example: ${t.title}`}>
                <span className="row-between">
                  <b>{t.title}</b>
                  <Badge>{KIND_LABEL[t.kind]}</Badge>
                </span>
                <span className="muted body">{t.hint}</span>
              </ChoiceCard>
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
            <FlexRow className="row-between" style={{ marginBottom: "var(--sp-12)" }}>
              <Badge>{KIND_LABEL[draft.kind]}</Badge>
              <Button variant="ghost" size="dense" onClick={() => setStep(1)}>
                Change type
              </Button>
            </FlexRow>
            <Field label="Name" htmlFor="name" hint="How it appears in lists">
              <InputField id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={draft.kind === "quit" ? "Focus" : "Writing"} />
            </Field>
            <RuleForm draft={draft} onChange={setDraft} />
            <RulePreview draft={draft} />
            <Disclosure compact summary="Privacy">
              <label className="check">
                <InputField type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /> Private habit – show only a discreet label outside its own page
              </label>
              {isPrivate ? (
                <Field label="Discreet label" htmlFor="displayLabel" hint={DISCREET_LABEL_HINT}>
                  <InputField id="displayLabel" className="input" value={displayLabel} onChange={(e) => setDisplayLabel(e.target.value)} placeholder="Focus" />
                </Field>
              ) : null}
            </Disclosure>
            {touched && !nameOk ? <Banner tone="warn">Give the habit a name.</Banner> : null}
            {touched && parsed && !parsed.rule ? <Banner tone="warn">{parsed.error}</Banner> : null}
            <Actions>
              <Button variant="primary" type="submit">
                Next: what counts
              </Button>
            </Actions>
          </Card>
        </form>
      ) : null}

      {step === 3 && draft && parsed?.rule ? (
        <Card>
          <FlexRow className="row-between">
            <h2 className="card-title">{name.trim()}</h2>
            <Badge>{KIND_LABEL[draft.kind]}</Badge>
          </FlexRow>
          <RulePreview draft={draft} />
          <div className="field">
            <label>Starts</label>
            <SegmentedControl
              label="Start"
              value={start}
              onChange={setStart}
              options={[
                { value: "today", label: "Today" },
                { value: "tomorrow", label: startDates ? `Tomorrow · ${formatDate(startDates.tomorrow, { month: "short", day: "numeric" })}` : "Tomorrow" },
                { value: "week", label: startDates ? `Next week · ${formatDate(startDates.week, { month: "short", day: "numeric" })}` : "Next week" },
              ]}
            />
          </div>
          <p className="muted body">
            The rule applies from {effectiveFrom ? formatDate(effectiveFrom, { weekday: "long", month: "long", day: "numeric" }) : "today"}; nothing is scheduled before that. You can change it later – changes
            apply from the day you make them; history keeps the old rule.
          </p>
          {create.isError ? <Banner tone="danger">Couldn't save: {describeError(create.error)}</Banner> : null}
          <Actions>
            <Button variant="ghost" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button variant="primary" onClick={save} disabled={create.isPending}>
              {create.isPending ? "Saving…" : "Save habit"}
            </Button>
          </Actions>
        </Card>
      ) : null}
    </>
  );
}
