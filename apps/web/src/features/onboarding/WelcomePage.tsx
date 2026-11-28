import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useCreateHabit, useHabits } from "../../api/habits";
import { describeError, useSettings, useUpdateSettings } from "../../api/hooks";
import { Actions, Badge, Banner, Button, ButtonLink, Card, ChoiceCard, Field, SelectField } from "../../design/components";
import { KIND_LABEL } from "../habits/format";
import { draftToRule } from "../habits/RuleForm";
import { TEMPLATES } from "../habits/templates";
import { deviceTimeZone, TIME_ZONES, WEEKDAYS } from "../settings/timezones";

const STEPS = ["Thread in one minute", "Your first rule", "Your planning day", "Honest by design"] as const;

/**
 * The introduction: four short steps that leave the workspace usable – one rule, the planning day,
 * and the two things that make Thread different (honest states, private but not encrypted).
 * Finishing or skipping is remembered on the server, so it appears once, on whichever device comes first.
 */
export function WelcomePage() {
  const [params, setParams] = useSearchParams();
  const step = Math.min(4, Math.max(1, Number(params.get("step") ?? "1") || 1));
  const navigate = useNavigate();
  const settings = useSettings();
  const update = useUpdateSettings();
  const go = (n: number) => setParams({ step: String(n) });
  const finish = () => {
    if (!settings.data) return;
    update.mutate({ patch: { onboardingDone: true }, ifMatch: settings.data.revision }, { onSuccess: () => void navigate("/today", { replace: true }) });
  };

  return (
    <div className="welcome">
      <ol className="steps" aria-label={`Step ${step} of ${STEPS.length}`}>
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i + 1 === step ? "step" : undefined} className={i + 1 < step ? "done" : ""} title={label} />
        ))}
      </ol>
      {step === 1 ? <Intro onStart={() => go(2)} onSkip={finish} busy={update.isPending || !settings.data} /> : null}
      {step === 2 ? <FirstRule onBack={() => go(1)} onNext={() => go(3)} /> : null}
      {step === 3 ? <PlanningDay onBack={() => go(2)} onNext={() => go(4)} /> : null}
      {step === 4 ? <Honesty onBack={() => go(3)} onFinish={finish} busy={update.isPending || !settings.data} /> : null}
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
    </div>
  );
}

function Intro({ onStart, onSkip, busy }: { onStart: () => void; onSkip: () => void; busy: boolean }) {
  return (
    <>
      <h1 className="page-title">Welcome to Thread</h1>
      <p className="lead">Set a rule. Make room for it. Record what happened.</p>
      {/* D67: one example moving through the four places says more than four cards about them. */}
      <Card>
        <h2 className="card-title">How one thing moves through Thread</h2>
        <ol className="flow" data-testid="welcome-flow">
          <li>
            <span className="flow-where">Notebook</span>
            <span>“I keep skipping my walk when the mornings are dark.”</span>
          </li>
          <li>
            <span className="flow-where">Habits</span>
            <span>The note becomes a rule you can read in one sentence: walk 20 minutes, five days a week.</span>
          </li>
          <li>
            <span className="flow-where">Plan</span>
            <span>A block gives it a time – Tuesday 07:30, linked to the habit. The block records nothing by itself.</span>
          </li>
          <li>
            <span className="flow-where">Today</span>
            <span>You check in: met, or not. A day without a check-in stays “not logged” – it never counts as done.</span>
          </li>
          <li>
            <span className="flow-where">Review</span>
            <span>Once a week: one obstacle, one change – a task, a block next week, or a rule change from today on.</span>
          </li>
        </ol>
      </Card>
      <Actions align="start">
        <Button variant="primary" onClick={onStart}>
          Start
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onSkip}>
          Skip the introduction
        </Button>
      </Actions>
    </>
  );
}

function FirstRule({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const habits = useHabits();
  const create = useCreateHabit();
  const navigate = useNavigate();
  const [lastCreated, setLastCreated] = useState<string | null>(null);
  const existing = habits.data ?? [];

  const applyTemplate = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    const parsed = draftToRule(t.draft);
    if (!parsed.rule) return;
    create.mutate({ name: t.name, rule: parsed.rule, isPrivate: false }, { onSuccess: (h) => setLastCreated(h.name) });
  };

  return (
    <>
      <h1 className="page-title">Your first rule</h1>
      <p className="lead">Pick an example to start from – every field stays editable later – or write your own. Changes to a rule always apply from the day you make them; history keeps the old rule.</p>
      {existing.length > 0 ? (
        <Banner tone="info">
          {existing.length === 1 ? "One habit is set up" : `${existing.length} habits are set up`}: {existing.map((h) => h.name).join(", ")}.{lastCreated ? " You can add more or continue." : ""}
        </Banner>
      ) : null}
      <div className="template-grid" data-testid="welcome-templates">
        {TEMPLATES.map((t) => (
          <ChoiceCard key={t.id} compact disabled={create.isPending} onClick={() => applyTemplate(t.id)} aria-label={`Use example: ${t.title}`}>
            <span className="row-between">
              <b>{t.title}</b>
              <Badge>{KIND_LABEL[t.kind]}</Badge>
            </span>
            <span className="muted body">{t.hint}</span>
          </ChoiceCard>
        ))}
      </div>
      {create.isError ? <Banner tone="danger">Couldn't save: {describeError(create.error)}</Banner> : null}
      <Actions align="start">
        <Button variant="primary" disabledReason={existing.length === 0 ? "Pick an example or write your own rule first." : null} onClick={onNext}>
          Continue
        </Button>
        <Button onClick={() => void navigate("/habits/new?from=welcome")}>Write my own rule</Button>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </Actions>
      <p className="muted body" style={{ marginTop: "var(--sp-12)" }}>
        A private commitment (porn-free, no masturbation, or a custom rule with a discreet label) is available under “Write my own rule”. It is optional and off unless you choose it.
      </p>
    </>
  );
}

function PlanningDay({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const settings = useSettings();
  const update = useUpdateSettings();
  const device = deviceTimeZone();
  const [timezone, setTimezone] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<number | null>(null);
  const tz = timezone ?? settings.data?.timezone ?? "Europe/Berlin";
  const ws = weekStart ?? settings.data?.weekStart ?? 1;
  const dirty = settings.data !== undefined && (tz !== settings.data.timezone || ws !== settings.data.weekStart);

  const save = () => {
    if (!settings.data) return;
    if (!dirty) {
      onNext();
      return;
    }
    update.mutate({ patch: { timezone: tz, weekStart: ws }, ifMatch: settings.data.revision }, { onSuccess: onNext });
  };

  return (
    <>
      <h1 className="page-title">Your planning day</h1>
      <p className="lead">Days and weeks close at midnight in one zone, for every habit. Pick the zone you live in; travelling does not move your record.</p>
      <Card>
        <Field label="Planning time zone" htmlFor="welcome-tz" hint={device && device !== tz ? `Your device says ${device}.` : undefined}>
          <SelectField id="welcome-tz" className="select" value={tz} onChange={(e) => setTimezone(e.target.value)}>
            {TIME_ZONES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </SelectField>
        </Field>
        {device && device !== tz ? (
          <Button size="dense" variant="ghost" onClick={() => setTimezone(device)}>
            Use {device}
          </Button>
        ) : null}
        <Field label="Week starts on" htmlFor="welcome-ws" hint="Weekly goals and the review follow this.">
          <SelectField id="welcome-ws" className="select" value={ws} onChange={(e) => setWeekStart(Number(e.target.value))}>
            {[1, 0, 6, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {WEEKDAYS[d]}
              </option>
            ))}
          </SelectField>
        </Field>
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      </Card>
      <Actions align="start">
        <Button variant="primary" disabled={!settings.data || update.isPending} onClick={save}>
          {dirty ? "Save and continue" : "Continue"}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </Actions>
    </>
  );
}

function Honesty({ onBack, onFinish, busy }: { onBack: () => void; onFinish: () => void; busy: boolean }) {
  return (
    <>
      <h1 className="page-title">Honest by design</h1>
      <p className="lead">Three things to know before you start.</p>
      <Card>
        <dl className="dest">
          <dt>Not logged is not done</dt>
          <dd>Open periods stay unlogged until you record them. A recorded miss breaks a streak; a quiet day only stops it. A past day can be logged on the habit page and stays marked as a late entry.</dd>
          <dt>Private, not encrypted</dt>
          <dd>A private habit shows only its discreet label on Today, in lists, in search and in the weekly review. That is a display setting: the server stores the full record, and whoever runs the server can read it.</dd>
          <dt>One change a week</dt>
          <dd>The review shows met, missed and not logged with their denominators, then asks for one obstacle and one change. No scores, no streak theatre.</dd>
        </dl>
      </Card>
      <Actions align="start">
        <Button variant="primary" disabled={busy} onClick={onFinish}>
          Go to Today
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <ButtonLink to="/settings" variant="ghost">
          Settings
        </ButtonLink>
      </Actions>
    </>
  );
}
