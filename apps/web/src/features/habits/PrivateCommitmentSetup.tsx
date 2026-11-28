import { useState } from "react";
import { useNavigate } from "react-router";
import { useCreateHabit } from "../../api/habits";
import { describeError } from "../../api/hooks";
import { Actions, Badge, Banner, Button, Card, ChoiceCheck, Field, Row, FlexRow, InputField } from "../../design/components";
import { DEFAULT_ALTERNATIVES, DISCREET_LABEL_HINT, PRIVATE_PRESETS, type PrivatePreset } from "./copy";
import { draftToRule, RulePreview, type QuitDraft } from "./RuleForm";

interface RuleSetup {
  preset: PrivatePreset;
  name: string;
  label: string;
  draft: QuitDraft;
}

/**
 * Private commitment preset: one or more separate quit rules (each with its own log and streak),
 * a reason and up to three pre-chosen alternatives for the reset flow. Disabled by default – this
 * screen only appears when the owner picks it.
 */
export function PrivateCommitmentSetup({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const create = useCreateHabit();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selected, setSelected] = useState<Set<PrivatePreset["id"]>>(new Set(["porn_free"]));
  const [setups, setSetups] = useState<RuleSetup[]>([]);
  const [reason, setReason] = useState("");
  const [alternatives, setAlternatives] = useState<string[]>([...DEFAULT_ALTERNATIVES]);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string[]>([]);

  const toggle = (id: PrivatePreset["id"]) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const toStep2 = () => {
    const list = PRIVATE_PRESETS.filter((p) => selected.has(p.id)).map(
      (preset): RuleSetup => ({ preset, name: preset.name, label: preset.label, draft: { kind: "quit", statement: preset.statement, breakDefinition: preset.breakDefinition } }),
    );
    if (list.length === 0) {
      setError("Pick at least one rule.");
      return;
    }
    setError(null);
    setSetups(list);
    setStep(2);
  };

  const updateSetup = (i: number, patch: Partial<RuleSetup>) => setSetups((s) => s.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  const toStep3 = () => {
    for (const s of setups) {
      if (!s.name.trim()) return setError("Every rule needs a name.");
      if (!s.label.trim()) return setError("Every rule needs a discreet label.");
      const parsed = draftToRule(s.draft);
      if (!parsed.rule) return setError(`${s.name || s.preset.title}: ${parsed.error}`);
    }
    setError(null);
    setStep(3);
  };

  const save = async () => {
    setError(null);
    const ids: string[] = [...created];
    try {
      for (const s of setups.slice(created.length)) {
        const parsed = draftToRule(s.draft);
        if (!parsed.rule) throw new Error(parsed.error);
        const habit = await create.mutateAsync({
          name: s.name.trim(),
          rule: parsed.rule,
          isPrivate: true,
          displayLabel: s.label.trim(),
          reason: reason.trim() || undefined,
          alternatives: alternatives.map((a) => a.trim()).filter(Boolean).slice(0, 3),
        });
        ids.push(habit.id);
        setCreated([...ids]);
      }
      void navigate(`/habits/${ids[0]}`, { replace: true });
    } catch (e) {
      setError(`Saved ${ids.length} of ${setups.length}. ${describeError(e)}`);
    }
  };

  return (
    <>
      {step === 1 ? (
        <Card>
          <FlexRow className="row-between" style={{ marginBottom: "var(--sp-12)" }}>
            <Badge tone="private">Private commitment</Badge>
            <Button variant="ghost" size="dense" onClick={onBack}>
              Back
            </Button>
          </FlexRow>
          <p className="rule-text">What do you actually mean? Each choice is a separate rule with its own log and streak – they are not the same thing.</p>
          <div className="stack">
            {PRIVATE_PRESETS.map((p) => (
              <ChoiceCheck key={p.id} checked={selected.has(p.id)} onChange={() => toggle(p.id)}>
                <b>{p.title}</b>
                <span className="muted body"> · {p.description}</span>
              </ChoiceCheck>
            ))}
          </div>
          <Field label="Why I chose this rule" htmlFor="reason" hint="Shown at the top of your reset plan. Optional.">
            <textarea id="reason" className="textarea short" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="I want my attention and my evenings back." />
          </Field>
          <div className="field">
            <label>Three things I can do instead</label>
            {alternatives.map((a, i) => (
              <InputField key={i} className="input" value={a} onChange={(e) => setAlternatives((list) => list.map((x, idx) => (idx === i ? e.target.value : x)))} aria-label={`Alternative ${i + 1}`} />
            ))}
            <span className="hint">The first one is offered when you tap “Need a reset?”. You can change these any time.</span>
          </div>
          <p className="muted body">{DISCREET_LABEL_HINT}</p>
          {error ? <Banner tone="warn">{error}</Banner> : null}
          <Actions>
            <Button variant="primary" onClick={toStep2}>
              Next: the rules
            </Button>
          </Actions>
        </Card>
      ) : null}

      {step === 2
        ? setups.map((s, i) => (
            <Card key={s.preset.id}>
              <FlexRow className="row-between" style={{ marginBottom: "var(--sp-8)" }}>
                <b>
                  Rule {i + 1} of {setups.length} · {s.preset.title}
                </b>
                <Badge tone="private">Private</Badge>
              </FlexRow>
              <div className="grid2">
                <Field label="Name (only on its own page)" htmlFor={`name-${i}`}>
                  <InputField id={`name-${i}`} className="input" value={s.name} onChange={(e) => updateSetup(i, { name: e.target.value })} placeholder={s.preset.title || "Name"} />
                </Field>
                <Field label="Discreet label (lists, Today)" htmlFor={`label-${i}`}>
                  <InputField id={`label-${i}`} className="input" value={s.label} onChange={(e) => updateSetup(i, { label: e.target.value })} placeholder="Focus" />
                </Field>
              </div>
              <Field label="Your rule, in one sentence" htmlFor={`statement-${i}`}>
                <InputField id={`statement-${i}`} className="input" value={s.draft.statement} onChange={(e) => updateSetup(i, { draft: { ...s.draft, statement: e.target.value } })} />
              </Field>
              <Field label="What exactly counts as breaking it?" htmlFor={`break-${i}`}>
                <textarea id={`break-${i}`} className="textarea short" value={s.draft.breakDefinition} onChange={(e) => updateSetup(i, { draft: { ...s.draft, breakDefinition: e.target.value } })} />
              </Field>
              <RulePreview draft={s.draft} />
            </Card>
          ))
        : null}
      {step === 2 ? (
        <>
          {error ? <Banner tone="warn">{error}</Banner> : null}
          <Actions>
            <Button variant="ghost" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button variant="primary" onClick={toStep3}>
              Next: confirm
            </Button>
          </Actions>
        </>
      ) : null}

      {step === 3 ? (
        <Card>
          <h2 className="card-title">Ready</h2>
          <ul className="rows">
            {setups.map((s) => (
              <Row as="li" key={s.preset.id} kind="history">
                <span className="muted body">{s.label}</span> <span>{s.name} – {draftToRule(s.draft).rule ? s.draft.statement : ""}</span>
              </Row>
            ))}
          </ul>
          <p className="muted body">
            {setups.length > 1 ? "Two separate rules, two logs, two streaks." : "One rule, one log, one streak."} Same honest rules as every quit habit: an unlogged day is not a kept day; a
            confirmed break resets the streak and keeps the record.
          </p>
          {error ? <Banner tone="danger">{error}</Banner> : null}
          <Actions>
            <Button variant="ghost" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button variant="primary" disabled={create.isPending} onClick={() => void save()}>
              {create.isPending ? "Saving…" : setups.length > 1 ? "Create both" : "Create"}
            </Button>
          </Actions>
        </Card>
      ) : null}
    </>
  );
}
