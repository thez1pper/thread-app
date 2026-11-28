// Command palette grammar (implementation plan, Phase C1). Pure parsing: the planning day and week start come
// from the server-backed context, never from the device clock. The palette executes the result.
import { addDays, weekdayOf, type LocalDate } from "./calendar.js";

export interface CommandContext {
  /** The server's planning date for "today". */
  today: LocalDate;
  /** 0 = Sunday … 6 = Saturday (settings.weekStart); kept for future "next week" phrases. */
  weekStart: number;
}

export type GoTarget = "today" | "habits" | "notebook" | "plan" | "review" | "settings";

export type Command =
  | { kind: "task"; title: string; dueDate: LocalDate | null; startMinute: number | null; projectName: string | null }
  | { kind: "checkin"; query: string }
  | { kind: "block"; title: string; date: LocalDate; startMinute: number; durationMin: number }
  | { kind: "note"; body: string }
  | { kind: "go"; target: GoTarget }
  | { kind: "search"; query: string };

const WEEKDAYS: Array<[number, string[]]> = [
  [0, ["sun", "sunday"]],
  [1, ["mon", "monday"]],
  [2, ["tue", "tues", "tuesday"]],
  [3, ["wed", "wednesday"]],
  [4, ["thu", "thur", "thurs", "thursday"]],
  [5, ["fri", "friday"]],
  [6, ["sat", "saturday"]],
];

const GO_TARGETS: Record<string, GoTarget> = {
  today: "today",
  habits: "habits",
  habit: "habits",
  notebook: "notebook",
  notes: "notebook",
  plan: "plan",
  review: "review",
  settings: "settings",
};

/** "today", "tomorrow" or a weekday name → the next such date strictly after today ("fri" on a Friday is next Friday). */
export function resolveDateWord(word: string, today: LocalDate): LocalDate | null {
  const w = word.toLowerCase();
  if (w === "today" || w === "tod") return today;
  if (w === "tomorrow" || w === "tmr" || w === "tom") return addDays(today, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  const found = WEEKDAYS.find(([, names]) => names.includes(w));
  if (!found) return null;
  const target = found[0];
  const current = weekdayOf(today);
  const ahead = (target - current + 7) % 7 || 7;
  return addDays(today, ahead);
}

/** "14:00", "9", "9:30", "2pm", "14h" → minute of day; null when it is not a clock time. */
export function parseClock(token: string): number | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|h)?$/i.exec(token.trim());
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const suffix = m[3]?.toLowerCase();
  if (min > 59) return null;
  if (suffix === "pm" && h < 12) h += 12;
  if (suffix === "am" && h === 12) h = 0;
  if (h > 23 && !(h === 24 && min === 0)) return null;
  return Math.min(h * 60 + min, 1439);
}

/** "9-11", "14:00-15:30", "9am-11am" → start and duration; an end before the start means "until midnight". */
export function parseRange(token: string): { startMinute: number; durationMin: number } | null {
  const m = /^([^-–]+)[-–]([^-–]+)$/.exec(token.trim());
  if (!m) return null;
  const start = parseClock(m[1]!);
  const end = parseClock(m[2]!);
  if (start === null || end === null) return null;
  const durationMin = end > start ? end - start : 1440 - start;
  if (durationMin <= 0) return null;
  return { startMinute: start, durationMin };
}

function splitWords(s: string): string[] {
  return s.trim().split(/\s+/).filter(Boolean);
}

/**
 * Pulls date, time and #project out of a task phrase, wherever they stand.
 * "Report tomorrow 14:00 #Work" → title "Report", due tomorrow, 14:00, project "Work".
 */
function parseTaskPhrase(phrase: string, ctx: CommandContext): Extract<Command, { kind: "task" }> {
  const words = splitWords(phrase);
  const rest: string[] = [];
  let dueDate: LocalDate | null = null;
  let startMinute: number | null = null;
  let projectName: string | null = null;
  for (const word of words) {
    if (word.startsWith("#") && word.length > 1) {
      projectName = word.slice(1);
      continue;
    }
    const date = resolveDateWord(word, ctx.today);
    if (date && dueDate === null) {
      dueDate = date;
      continue;
    }
    const clock = /^\d{1,2}:\d{2}(am|pm)?$|^\d{1,2}(am|pm)$/i.test(word) ? parseClock(word) : null;
    if (clock !== null && startMinute === null) {
      startMinute = clock;
      continue;
    }
    rest.push(word);
  }
  return { kind: "task", title: rest.join(" ").trim(), dueDate, startMinute, projectName };
}

function parseBlockPhrase(phrase: string, ctx: CommandContext): Command {
  const words = splitWords(phrase);
  let date: LocalDate | null = null;
  let range: { startMinute: number; durationMin: number } | null = null;
  const rest: string[] = [];
  for (const word of words) {
    if (!range) {
      const r = parseRange(word);
      if (r) {
        range = r;
        continue;
      }
    }
    if (!date) {
      const d = resolveDateWord(word, ctx.today);
      if (d) {
        date = d;
        continue;
      }
    }
    rest.push(word);
  }
  if (!range) return { kind: "search", query: phrase.trim() };
  return { kind: "block", title: rest.join(" ").trim() || "Block", date: date ?? ctx.today, startMinute: range.startMinute, durationMin: range.durationMin };
}

/** The palette's grammar. Anything that is not a recognised command is a search. */
export function parseCommand(input: string, ctx: CommandContext): Command {
  const text = input.trim();
  if (!text) return { kind: "search", query: "" };
  const lower = text.toLowerCase();
  const verb = (prefix: string) => (lower === prefix ? "" : lower.startsWith(`${prefix} `) ? text.slice(prefix.length + 1) : null);

  const task = verb("task") ?? verb("todo");
  if (task !== null) return parseTaskPhrase(task, ctx);

  const checkin = verb("check in") ?? verb("checkin") ?? verb("done");
  if (checkin !== null) return { kind: "checkin", query: checkin.trim() };

  const block = verb("block");
  if (block !== null) return parseBlockPhrase(block, ctx);

  const note = verb("note");
  if (note !== null) return { kind: "note", body: note.trim() };

  const go = verb("go") ?? verb("open");
  if (go !== null && GO_TARGETS[go.trim().toLowerCase()]) return { kind: "go", target: GO_TARGETS[go.trim().toLowerCase()]! };
  if (GO_TARGETS[lower]) return { kind: "go", target: GO_TARGETS[lower]! };

  return { kind: "search", query: text };
}

/** Short human description of what Enter will do, for the palette's hint line. */
export function describeCommand(cmd: Command): string {
  switch (cmd.kind) {
    case "task":
      return `Add task “${cmd.title || "…"}”${cmd.dueDate ? ` due ${cmd.dueDate}` : ""}${cmd.startMinute !== null ? ` with a block at ${String(Math.floor(cmd.startMinute / 60)).padStart(2, "0")}:${String(cmd.startMinute % 60).padStart(2, "0")}` : ""}${cmd.projectName ? ` in #${cmd.projectName}` : ""}`;
    case "checkin":
      return cmd.query ? `Check in “${cmd.query}”` : "Check in which habit?";
    case "block":
      return `Add block “${cmd.title}” on ${cmd.date}, ${cmd.durationMin} min`;
    case "note":
      return cmd.body ? "Write this as a new note" : "Write a note";
    case "go":
      return `Go to ${cmd.target}`;
    default:
      return cmd.query.length >= 2 ? `Search “${cmd.query}”` : "Type to search, or a command: task, check in, block, note, go";
  }
}
