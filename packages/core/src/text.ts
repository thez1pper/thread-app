// Human-readable rule sentences and "what counts" examples (English UI, decision D2).
import type { BuildMeasure, BuildRule, HabitRule, QuitRule, ReduceRule } from "./rules.js";
import { minimumOf } from "./rules.js";

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function listWithAnd(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1);
}

function endSentence(s: string): string {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

export function unitText(measure: BuildMeasure, n: number): string {
  if (measure.type === "duration") return `${n} minute${n === 1 ? "" : "s"}`;
  if (measure.type === "quantity") return `${n} ${measure.unit}`;
  return "";
}

function scheduleText(rule: BuildRule): string {
  const s = rule.schedule;
  if (s.type === "daily") return "every day";
  if (s.type === "weekdays") {
    const days = [...s.days].sort((a, b) => a - b).map((d) => WEEKDAY_NAMES[d]!);
    return `on ${listWithAnd(days)}`;
  }
  return `on ${s.targetDays} day${s.targetDays === 1 ? "" : "s"} each week`;
}

function buildSentence(rule: BuildRule): string {
  const m = rule.measure;
  const amount = m.type === "boolean" ? "" : m.type === "duration" ? ` for ${unitText(m, m.target)}` : ` ${unitText(m, m.target)}`;
  const lead = rule.cue ? `${capitalize(rule.cue.trim().replace(/[.,]$/, ""))} ${scheduleText(rule)}` : capitalize(scheduleText(rule));
  let sentence = `${lead}, ${rule.action.trim().replace(/\.$/, "")}${amount}.`;
  if (m.type !== "boolean" && m.minimum !== null && m.minimum < m.target) {
    sentence += ` ${capitalize(unitText(m, m.minimum))} is my minimum.`;
  }
  return sentence;
}

function reduceSentence(rule: ReduceRule): string {
  const per = rule.period === "day" ? "per day" : "per week";
  if (rule.limit.measure === "duration") {
    const n = rule.limit.max;
    return `No more than ${n} minute${n === 1 ? "" : "s"} of ${rule.behavior} ${per}.`;
  }
  return `No more than ${rule.limit.max} ${rule.behavior} ${per}.`;
}

function quitSentence(rule: QuitRule): string {
  return endSentence(rule.statement);
}

/** One readable sentence; shown before saving and everywhere the rule is displayed. */
export function ruleSentence(rule: HabitRule): string {
  if (rule.kind === "build") return buildSentence(rule);
  if (rule.kind === "reduce") return reduceSentence(rule);
  return quitSentence(rule);
}

function buildExample(rule: BuildRule): string {
  const m = rule.measure;
  const dayWord = rule.schedule.type === "weekly" ? "day" : "scheduled day";
  if (m.type === "boolean") {
    if (rule.schedule.type === "weekly") {
      return `Marking it done on ${rule.schedule.targetDays} different days of a week counts as a met week. Two check-ins on the same day count once.`;
    }
    return `Marking it done on a ${dayWord} counts as met. A day you don't log is "not logged" – it never counts as done.`;
  }
  const min = minimumOf(m);
  const parts = [`Logging ${unitText(m, min)} or more on a ${dayWord} counts as met`];
  if (min < m.target) parts.push(`${unitText(m, m.target)} or more counts as the full target`);
  let text = `${parts.join("; ")}.`;
  if (min < m.target) {
    const sample = Math.round((min + m.target) / 2);
    text += ` Example: ${unitText(m, sample)} meets the minimum, not the full target.`;
  }
  if (rule.schedule.type === "weekly") {
    text += ` ${rule.schedule.targetDays} such days in one week make the week met.`;
  }
  return text;
}

function reduceExample(rule: ReduceRule): string {
  const period = rule.period;
  const limit = rule.limit.measure === "duration" ? `${rule.limit.max} minutes` : `${rule.limit.max}`;
  return (
    `A ${period} counts as met only when you close it with a confirmed total of ${limit} or less. ` +
    `Going over the limit at any point marks the ${period} as missed – and it stays that way, even if the next ${period} goes better. ` +
    `A ${period} you never close is "not logged", not a pass.`
  );
}

function quitExample(rule: QuitRule): string {
  return (
    `Kept: a day you check in with "Kept my rule". ` +
    `Broke: ${endSentence(rule.breakDefinition)} ` +
    `A day without a check-in is "not logged" – it never counts as kept, and a confirmed break resets the streak while your record stays.`
  );
}

/** Concrete description of what would count as meeting the rule. */
export function ruleExample(rule: HabitRule): string {
  if (rule.kind === "build") return buildExample(rule);
  if (rule.kind === "reduce") return reduceExample(rule);
  return quitExample(rule);
}
