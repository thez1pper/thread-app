import type { HabitKind } from "@thread/core";
import { emptyDraft, type RuleDraft } from "./RuleForm";

/** Examples to start from. They only pre-fill the rule form – every field stays editable, nothing is a program. */
export interface HabitTemplate {
  id: string;
  kind: HabitKind;
  title: string;
  name: string;
  hint: string;
  draft: RuleDraft;
}

type BuildDraft = Extract<RuleDraft, { kind: "build" }>;
type ReduceDraft = Extract<RuleDraft, { kind: "reduce" }>;
type QuitDraft = Extract<RuleDraft, { kind: "quit" }>;

const build = (patch: Partial<BuildDraft>): RuleDraft => ({ ...(emptyDraft("build") as BuildDraft), ...patch });
const reduce = (patch: Partial<ReduceDraft>): RuleDraft => ({ ...(emptyDraft("reduce") as ReduceDraft), ...patch });
const quit = (patch: Partial<QuitDraft>): RuleDraft => ({ ...(emptyDraft("quit") as QuitDraft), ...patch });

export const TEMPLATES: HabitTemplate[] = [
  { id: "walk", kind: "build", title: "Walk 20 minutes", name: "Walk", hint: "Every day · 10 minutes is the minimum", draft: build({ action: "walk", scheduleType: "daily", measureType: "duration", target: "20", minimum: "10" }) },
  { id: "read", kind: "build", title: "Read before bed", name: "Reading", hint: "Every day · yes / no", draft: build({ action: "read a few pages", cue: "After getting into bed", scheduleType: "daily", measureType: "boolean" }) },
  { id: "strength", kind: "build", title: "Strength training 3× a week", name: "Strength", hint: "Any 3 days · yes / no", draft: build({ action: "do a strength session", scheduleType: "weekly", targetDays: "3", measureType: "boolean" }) },
  {
    id: "write",
    kind: "build",
    title: "Write 200 words on weekdays",
    name: "Writing",
    hint: "Mon–Fri · 50 words is the minimum",
    draft: build({ action: "write", cue: "After coffee", scheduleType: "weekdays", days: [1, 2, 3, 4, 5], measureType: "quantity", unit: "words", target: "200", minimum: "50" }),
  },
  { id: "phone-evening", kind: "reduce", title: "Phone after 8 pm under 30 minutes", name: "Evening phone", hint: "Limit per day · credit after you confirm the total", draft: reduce({ behavior: "phone use after 8 pm", measure: "duration", max: "30", period: "day" }) },
  { id: "coffee", kind: "reduce", title: "At most 2 coffees a day", name: "Coffee", hint: "Count per day", draft: reduce({ behavior: "coffee", measure: "count", max: "2", period: "day" }) },
  { id: "takeout", kind: "reduce", title: "Takeout at most twice a week", name: "Takeout", hint: "Count per week", draft: reduce({ behavior: "ordering takeout", measure: "count", max: "2", period: "week" }) },
  { id: "phone-bed", kind: "quit", title: "No phone in bed", name: "Phone-free bed", hint: "You define what counts as a break", draft: quit({ statement: "No phone in bed.", breakDefinition: "Picking it up after lying down, for anything but the alarm." }) },
  { id: "smoking", kind: "quit", title: "No smoking", name: "Smoke-free", hint: "Kept / broke – one tap each day", draft: quit({ statement: "No cigarettes.", breakDefinition: "Any cigarette, even a single drag." }) },
];
