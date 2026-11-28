import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LAPSE_COPY, LAPSE_QUESTION } from "../features/habits/copy";

/**
 * Copy guide (docs/04-copy.md): words that must never appear in the interface. Scans every UI source file for
 * string literals and JSX text; test files and this file are left out.
 */
const FORBIDDEN: Array<[RegExp, string]> = [
  [/\bshame(ful|less)?\b/i, "shame"],
  [/\bpurity\b/i, "purity"],
  [/\bclean streak\b/i, "clean streak"],
  [/\bdopamin\w*/i, "dopamine"],
  [/\bhormon\w*/i, "hormone"],
  [/\bdetox\b/i, "detox"],
  [/\brelapse\w*/i, "relapse"],
  [/\bwillpower\b/i, "willpower"],
  [/\bguilt\w*/i, "guilt"],
  [/\bstreak freeze\b/i, "streak freeze"],
  [/\bconfetti\b/i, "confetti"],
  [/\bcheat(ed|ing)? day\b/i, "cheat day"],
  [/\bfail(ure|ed)? as a person\b/i, "moralising failure"],
  [/\bwe detect(ed)?\b|\bblocks? websites\b|\bblocking\b.*\bsites\b/i, "detection or blocking claims"],
  // A claim of encryption is forbidden; the honest disclaimer ("not end-to-end encrypted") is required.
  [/(?<!\bnot\s)(?<!\bnot\s\*\*)\b(end-to-end|fully|securely) encrypted\b/i, "encryption claim"],
];

const ROOTS = [join(__dirname, ".."), join(__dirname, "..", "..", "..", "..", "packages", "core", "src", "text.ts")];

function sourceFiles(root: string): string[] {
  const st = statSync(root);
  if (st.isFile()) return [root];
  const out: string[] = [];
  for (const name of readdirSync(root)) {
    const full = join(root, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith("copy-forbidden.test.ts")) out.push(full);
  }
  return out;
}

/** Strings a user can read: string literals, template literals and JSX text – not identifiers or comments. */
function readableStrings(source: string): string {
  // Inline formatting tags split sentences in JSX ("It is <b>not</b> encrypted"); drop them so phrases stay whole.
  const withoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/.*$/gm, " ")
    .replace(/<\/?(b|i|em|strong|code|span)[^>]*>/g, "");
  const literals = [...withoutComments.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g)].map((m) => m[0]);
  const jsxText = [...withoutComments.matchAll(/>\s*([^<>{}]+?)\s*</g)].map((m) => m[1] ?? "");
  return [...literals, ...jsxText].join("\n");
}

describe("forbidden words in UI copy", () => {
  const files = ROOTS.flatMap(sourceFiles);

  it("scans a meaningful number of files", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it.each(files.map((f) => [f.replace(/^.*\/apps\/web\/src\//, "web/").replace(/^.*\/packages\//, "packages/"), f] as const))("%s", (_label, file) => {
    const text = readableStrings(readFileSync(file, "utf8"));
    const hits = FORBIDDEN.filter(([re]) => re.test(text)).map(([, name]) => name);
    expect(hits).toEqual([]);
  });

  it("keeps the lapse sentence and its single question verbatim", () => {
    expect(LAPSE_COPY).toBe("Rule broken. Streak reset. Your record stays. Pick your next move.");
    expect(LAPSE_QUESTION).toBe("What will you change before the next high-risk moment?");
    expect((LAPSE_COPY.match(/\?/g) ?? []).length).toBe(0);
    expect((LAPSE_QUESTION.match(/\?/g) ?? []).length).toBe(1);
  });
});
