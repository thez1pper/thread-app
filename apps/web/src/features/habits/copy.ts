// Fixed wording for the honest-tone flows. The rules live in docs/04-copy.md and are enforced by design/copy-forbidden.test.ts:
// direct, no shame, no purity scores, no hormone/dopamine or health claims, no blocking claims.

export const LAPSE_COPY = "Rule broken. Streak reset. Your record stays. Pick your next move.";
export const LAPSE_QUESTION = "What will you change before the next high-risk moment?";
export const URGE_NOTE = "An urge is not a lapse. The reset flow earns no streak credit.";
export const DISCREET_LABEL_HINT = "A discreet label hides the name in lists and on Today. It is not encryption – the server stores the full record.";
export const DEFAULT_ALTERNATIVES = ["Put the phone down and leave the room", "Go for a walk", "Open my linked task and work on it for five minutes"];
export const DEFAULT_REASON_FALLBACK = "You set this rule for a reason. Keep it in mind for the next ten minutes.";

export interface PrivatePreset {
  id: "porn_free" | "no_masturbation" | "custom";
  title: string;
  description: string;
  name: string;
  label: string;
  statement: string;
  breakDefinition: string;
}

/** Each preset is its own rule with its own log and streak. They are deliberately not equated. */
export const PRIVATE_PRESETS: PrivatePreset[] = [
  {
    id: "porn_free",
    title: "Porn-free",
    description: "No pornography, in any form.",
    name: "Porn-free",
    label: "Focus",
    statement: "No porn – on any device, in any form.",
    breakDefinition: "Deliberately opening pornography, even briefly.",
  },
  {
    id: "no_masturbation",
    title: "No masturbation",
    description: "A separate rule with its own streak.",
    name: "No masturbation",
    label: "Steady",
    statement: "No masturbation.",
    breakDefinition: "Any deliberate session, however short.",
  },
  {
    id: "custom",
    title: "Custom rule",
    description: "Write your own commitment.",
    name: "",
    label: "Private",
    statement: "",
    breakDefinition: "",
  },
];
