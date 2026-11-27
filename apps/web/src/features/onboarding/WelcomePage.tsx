import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useCreateHabit, useHabits } from "../../api/habits";
import { describeError, useSettings, useUpdateSettings } from "../../api/hooks";
import { Badge, Banner, Button, Card, Field } from "../../design/components";
import { KIND_LABEL, KIND_TONE } from "../habits/format";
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
      <p className="lead">A private place for rules you keep, the plan around them, and an honest record of how it went.</p>
      <Card>
        <h2 className="card-title">The loop</h2>
        <ol className="plain loop">
          <li>
            <b>Set a rule</b> you can read in one sentence – build, reduce or quit something.
          </li>
          <li>
            <b>Decide what to do in the moment</b> – a reason and up to three pre-chosen actions for when it gets hard.
          </li>
          <li>
            <b>Check in honestly</b> – a day without a check-in stays “not logged”. It never counts as done.
          </li>
          <li>
            <b>Adjust the plan</b> once a week: one obstacle, one change.
          </li>
        </ol>
      </Card>
      <Card>
        <h2 className="card-title">Four places</h2>
        <dl className="dest">
          <dt>Today</dt>
          <dd>Do and check in: the day in order, then your habits, then reminders.</dd>
          <dt>Habits</dt>
          <dd>Rules and their history – pause, archive, log a past day, change a rule from today on.</dd>
          <dt>Notebook</dt>
          <dd>Think first. A note can become a habit, a task or a block.</dd>
          <dt>Plan</dt>
          <dd>Give things a time: tasks, blocks, one main commitment per day.</dd>
        </dl>
      </Card>
      <div className="row wrap">
        <Button variant="primary" onClick={onStart}>
          Start
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onSkip}>
          Skip the introduction
        </Button>
      </div>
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
          <button key={t.id} type="button" className="glass template" disabled={create.isPending} onClick={() => applyTemplate(t.id)} aria-label={`Use example: ${t.title}`}>
            <span className="row-between">
              <b>{t.title}</b>
              <Badge tone={KIND_TONE[t.kind]}>{KIND_LABEL[t.kind]}</Badge>
            </span>
            <span className="muted">{t.hint}</span>
          </button>
        ))}
      </div>
      {create.isError ? <Banner tone="danger">Couldn't save: {describeError(create.error)}</Banner> : null}
      <div className="row wrap" style={{ marginTop: 14 }}>
        <Button variant="primary" disabled={existing.length === 0} onClick={onNext}>
          Continue
        </Button>
        <Button onClick={() => void navigate("/habits/new?from=welcome")}>Write my own rule</Button>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
      <p className="muted" style={{ marginTop: 10 }}>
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
          <select id="welcome-tz" className="select" value={tz} onChange={(e) => setTimezone(e.target.value)}>
            {TIME_ZONES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </Field>
        {device && device !== tz ? (
          <Button size="sm" variant="ghost" onClick={() => setTimezone(device)}>
            Use {device}
          </Button>
        ) : null}
        <Field label="Week starts on" htmlFor="welcome-ws" hint="Weekly goals and the review follow this.">
          <select id="welcome-ws" className="select" value={ws} onChange={(e) => setWeekStart(Number(e.target.value))}>
            {[1, 0, 6, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {WEEKDAYS[d]}
              </option>
            ))}
          </select>
        </Field>
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      </Card>
      <div className="row wrap">
        <Button variant="primary" disabled={!settings.data || update.isPending} onClick={save}>
          {dirty ? "Save and continue" : "Continue"}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
    </>
  );
}

function Honesty({ onBack, onFinish, busy }: { onBack: () => void; onFinish: () => void; busy: boolean }) {
  return (
    <>
      <h1 className="page-title">Honest by design</h1>
      <p className="lead">Three things to know before you start.</p>
      <Card>
        <h2 className="card-title">Not logged is not done</h2>
        <p className="muted" style={{ margin: 0 }}>
          A day without a check-in stays “not logged”. It never turns into a success, and nothing is ever filled in for you. A recorded miss breaks a streak; a quiet day only stops it. You can log a past day on the habit page – it counts and stays marked as a late entry.
        </p>
      </Card>
      <Card>
        <h2 className="card-title">Private, not encrypted</h2>
        <p className="muted" style={{ margin: 0 }}>
          A private habit shows only its discreet label on Today, in lists, in search and in the weekly review. That is a display setting: the server stores the full record, and whoever runs the server can read it. Export, import and deletion are under Settings → Your data.
        </p>
      </Card>
      <Card>
        <h2 className="card-title">One change a week</h2>
        <p className="muted" style={{ margin: 0 }}>
          The weekly review shows met, missed and not logged with their denominators, then asks for one obstacle and one change – applied as a task, a block next week or a rule change from today on. No scores, no streak theatre.
        </p>
      </Card>
      <div className="row wrap">
        <Button variant="primary" disabled={busy} onClick={onFinish}>
          Go to Today
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Link to="/settings" className="btn btn-ghost">
          Settings
        </Link>
      </div>
    </>
  );
}
