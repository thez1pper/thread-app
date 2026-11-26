import { HabitRuleSchema, WEEKDAY_SHORT, ruleExample, ruleSentence, type HabitKind, type HabitRule } from "@thread/core";
import { Field } from "../../design/components";

// Form drafts keep raw strings so partial input never crashes; draftToRule() validates with the shared schema.
export type BuildDraft = {
  kind: "build";
  action: string;
  cue: string;
  scheduleType: "daily" | "weekdays" | "weekly";
  days: number[];
  targetDays: string;
  measureType: "boolean" | "duration" | "quantity";
  unit: string;
  target: string;
  minimum: string;
};
export type ReduceDraft = { kind: "reduce"; behavior: string; measure: "duration" | "count"; max: string; period: "day" | "week" };
export type QuitDraft = { kind: "quit"; statement: string; breakDefinition: string };
export type RuleDraft = BuildDraft | ReduceDraft | QuitDraft;

export function emptyDraft(kind: HabitKind): RuleDraft {
  if (kind === "build") {
    return { kind, action: "", cue: "", scheduleType: "daily", days: [1, 3, 5], targetDays: "3", measureType: "boolean", unit: "", target: "20", minimum: "" };
  }
  if (kind === "reduce") return { kind, behavior: "", measure: "duration", max: "30", period: "day" };
  return { kind, statement: "", breakDefinition: "" };
}

export function draftFromRule(rule: HabitRule): RuleDraft {
  if (rule.kind === "build") {
    const m = rule.measure;
    return {
      kind: "build",
      action: rule.action,
      cue: rule.cue ?? "",
      scheduleType: rule.schedule.type,
      days: rule.schedule.type === "weekdays" ? rule.schedule.days : [1, 3, 5],
      targetDays: rule.schedule.type === "weekly" ? String(rule.schedule.targetDays) : "3",
      measureType: m.type,
      unit: m.type === "quantity" ? m.unit : "",
      target: m.type === "boolean" ? "20" : String(m.target),
      minimum: m.type !== "boolean" && m.minimum !== null ? String(m.minimum) : "",
    };
  }
  if (rule.kind === "reduce") return { kind: "reduce", behavior: rule.behavior, measure: rule.limit.measure, max: String(rule.limit.max), period: rule.period };
  return { kind: "quit", statement: rule.statement, breakDefinition: rule.breakDefinition };
}

const num = (s: string): number | null => {
  const t = s.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

export function draftToRule(d: RuleDraft): { rule: HabitRule; error: null } | { rule: null; error: string } {
  let candidate: unknown;
  if (d.kind === "build") {
    const schedule =
      d.scheduleType === "daily"
        ? { type: "daily" }
        : d.scheduleType === "weekdays"
          ? { type: "weekdays", days: [...d.days].sort((a, b) => a - b) }
          : { type: "weekly", targetDays: num(d.targetDays) };
    const measure =
      d.measureType === "boolean"
        ? { type: "boolean" }
        : d.measureType === "duration"
          ? { type: "duration", minimum: num(d.minimum), target: num(d.target) }
          : { type: "quantity", unit: d.unit, minimum: num(d.minimum), target: num(d.target) };
    candidate = { kind: "build", action: d.action, ...(d.cue.trim() ? { cue: d.cue } : {}), schedule, measure };
  } else if (d.kind === "reduce") {
    candidate = { kind: "reduce", behavior: d.behavior, limit: { measure: d.measure, max: num(d.max) }, period: d.period };
  } else {
    candidate = { kind: "quit", statement: d.statement, breakDefinition: d.breakDefinition };
  }
  const parsed = HabitRuleSchema.safeParse(candidate);
  if (parsed.success) return { rule: parsed.data, error: null };
  const issue = parsed.error.issues[0];
  const path = issue?.path.join(".") ?? "";
  return { rule: null, error: `${path ? `${path}: ` : ""}${issue?.message ?? "Invalid rule"}` };
}

export function RulePreview({ draft }: { draft: RuleDraft }) {
  const r = draftToRule(draft);
  if (!r.rule) {
    return (
      <div className="preview preview-incomplete" aria-live="polite">
        <div className="lbl">Your rule, in one sentence</div>
        <div className="muted">Fill in the fields above – {r.error}</div>
      </div>
    );
  }
  return (
    <div className="preview" aria-live="polite">
      <div className="lbl">Your rule, in one sentence</div>
      <p className="sentence">{ruleSentence(r.rule)}</p>
      <div className="lbl">What counts</div>
      <p className="muted" style={{ margin: 0 }}>
        {ruleExample(r.rule)}
      </p>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function RuleForm({ draft, onChange }: { draft: RuleDraft; onChange: (d: RuleDraft) => void }) {
  if (draft.kind === "build") {
    const set = (patch: Partial<BuildDraft>) => onChange({ ...draft, ...patch });
    const unitLabel = draft.measureType === "duration" ? "minutes" : draft.unit || "units";
    return (
      <>
        <Field label="What will you do?" htmlFor="action" hint="Imperative, short: write · read · stretch">
          <input id="action" className="input" value={draft.action} onChange={(e) => set({ action: e.target.value })} placeholder="write" />
        </Field>
        <Field label="Cue (optional)" htmlFor="cue" hint="The moment that triggers it">
          <input id="cue" className="input" value={draft.cue} onChange={(e) => set({ cue: e.target.value })} placeholder="After coffee" />
        </Field>
        <div className="field">
          <label>When</label>
          <Segmented
            label="Schedule"
            value={draft.scheduleType}
            onChange={(v) => set({ scheduleType: v })}
            options={[
              { value: "daily", label: "Every day" },
              { value: "weekdays", label: "Set weekdays" },
              { value: "weekly", label: "Days per week" },
            ]}
          />
          {draft.scheduleType === "weekdays" ? (
            <div className="daypick" role="group" aria-label="Weekdays">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={draft.days.includes(d)}
                  className={draft.days.includes(d) ? "on" : ""}
                  onClick={() => set({ days: draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d] })}
                >
                  {WEEKDAY_SHORT[d]}
                </button>
              ))}
            </div>
          ) : null}
          {draft.scheduleType === "weekly" ? (
            <div className="row">
              <input
                id="targetDays"
                className="input"
                style={{ width: 90 }}
                inputMode="numeric"
                value={draft.targetDays}
                onChange={(e) => set({ targetDays: e.target.value })}
                aria-label="Days per week"
              />
              <span className="muted">distinct days each week</span>
            </div>
          ) : null}
        </div>
        <div className="field">
          <label>How do you check in?</label>
          <Segmented
            label="Measure"
            value={draft.measureType}
            onChange={(v) => set({ measureType: v })}
            options={[
              { value: "boolean", label: "Done / not done" },
              { value: "duration", label: "Minutes" },
              { value: "quantity", label: "Quantity" },
            ]}
          />
        </div>
        {draft.measureType !== "boolean" ? (
          <div className="grid2">
            {draft.measureType === "quantity" ? (
              <Field label="Unit" htmlFor="unit">
                <input id="unit" className="input" value={draft.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="pages" />
              </Field>
            ) : null}
            <Field label={`Full target (${unitLabel})`} htmlFor="target">
              <input id="target" className="input" inputMode="decimal" value={draft.target} onChange={(e) => set({ target: e.target.value })} />
            </Field>
            <Field label={`Minimum (${unitLabel}, optional)`} htmlFor="minimum" hint="Counts as participation; leave empty if minimum = target">
              <input id="minimum" className="input" inputMode="decimal" value={draft.minimum} onChange={(e) => set({ minimum: e.target.value })} placeholder="5" />
            </Field>
          </div>
        ) : null}
      </>
    );
  }

  if (draft.kind === "reduce") {
    const set = (patch: Partial<ReduceDraft>) => onChange({ ...draft, ...patch });
    return (
      <>
        <Field label="What do you want less of?" htmlFor="behavior" hint={draft.measure === "duration" ? "An activity: scrolling, TV" : "A plural noun: coffees, cigarettes"}>
          <input id="behavior" className="input" value={draft.behavior} onChange={(e) => set({ behavior: e.target.value })} placeholder={draft.measure === "duration" ? "scrolling" : "coffees"} />
        </Field>
        <div className="field">
          <label>Measured as</label>
          <Segmented
            label="Measure"
            value={draft.measure}
            onChange={(v) => set({ measure: v })}
            options={[
              { value: "duration", label: "Minutes" },
              { value: "count", label: "Count" },
            ]}
          />
        </div>
        <div className="grid2">
          <Field label={draft.measure === "duration" ? "Limit (minutes)" : "Limit (count)"} htmlFor="max">
            <input id="max" className="input" inputMode="decimal" value={draft.max} onChange={(e) => set({ max: e.target.value })} />
          </Field>
          <div className="field">
            <label>Per</label>
            <Segmented
              label="Period"
              value={draft.period}
              onChange={(v) => set({ period: v })}
              options={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
              ]}
            />
          </div>
        </div>
      </>
    );
  }

  const set = (patch: Partial<QuitDraft>) => onChange({ ...draft, ...patch });
  return (
    <>
      <Field label="Your rule, in one sentence" htmlFor="statement" hint="Write it the way you would say it to yourself">
        <input id="statement" className="input" value={draft.statement} onChange={(e) => set({ statement: e.target.value })} placeholder="No porn – on any device, in any form" />
      </Field>
      <Field label="What exactly counts as breaking it?" htmlFor="breakDefinition" hint="Be concrete; this is what you check against">
        <textarea
          id="breakDefinition"
          className="textarea"
          style={{ minHeight: 90 }}
          value={draft.breakDefinition}
          onChange={(e) => set({ breakDefinition: e.target.value })}
          placeholder="Deliberately opening pornography, even briefly."
        />
      </Field>
    </>
  );
}
