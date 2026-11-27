# Brief for an outside review: make Thread feel finished

You are a senior product designer with a research mindset, strong on information architecture, interaction design and copy, and familiar with behaviour-change products and their failure modes. You are reviewing a working app and proposing a complete, coherent update. Your output goes to the engineer who built the app and will implement your proposal, so decide rather than list options, and be concrete down to screen order and wording.

## What Thread is

Thread is a private, single-user web app: habits first, with a notebook and a planner around them. Its loop: set a rule you can read in one sentence → decide what to do in the moment → check in honestly → adjust the plan once a week. Four destinations: Today, Habits, Notebook, Plan, plus a weekly Review. Habit types are Build, Reduce and Quit. There is an optional private preset for commitments like porn-free or no masturbation, each a separate rule with a discreet display label.

Non-negotiable principles (they are the product, not constraints to design around):

- Honest states. A day without a check-in stays "not logged" and never becomes a success. A recorded miss breaks a streak; a quiet day only stops it. Nothing is ever filled in automatically. Reduce habits earn credit only after the owner confirms the total; going over the limit is final. Every rate names its denominator.
- No shame, no purity scores, no dopamine, hormone or health claims, no "clean streak" language, no detection or blocking claims. After a lapse: "Rule broken. Streak reset. Your record stays. Pick your next move." and exactly one optional question.
- Privacy. Private habit names appear only on their own page; everywhere else (Today, lists, search, review, URLs, titles, notifications, logs) only the discreet label. The label is a display setting, not encryption, and the app says so.
- Server is the authority: planning time zone, week start, day start and all period evaluation live there. Drafts survive connection loss in memory only; the app warns before losing them.
- Single user, English UI, dark "Glass" visual style (translucent cards on a coloured mesh background), installable PWA, works on phone and desktop.
- Notifications, if any, carry counts only.

## What exists today

Everything below is built, tested and running. Read the code rather than trusting this list.

- Today: agenda first (main commitment pinned, every block of the day on a timeline with a "now" line, tasks due as "Anytime today"), then habits as one-tap rows (done ones collapsed), then reminders (open review, yesterday without check-in, pauses ending, no note yet, backup due), then "Close the day". From 18:00 a "Tomorrow" card. Active reset plan on top.
- Habits: wizard with examples, Build/Reduce/Quit rules with minimum vs target, weekly goals with distinct days, start date, prospective rule changes, corrections and late entries, pauses, archive, permanent delete, reorder, reset plan with reason and pre-chosen actions and a timer, urge log, calendar grid, 12-week bars, weekday pattern, risk hours.
- Notebook: autosave with server-side revision checks and visible conflicts, a note becomes a habit, task or block, daily journal note, filters, search.
- Plan: projects and tasks (due dates, notes, done list), time blocks linked to habits and tasks, one main commitment per day, week strip, copy a day.
- Review: met / missed / not logged with denominators, last week beside this week, private habits hidden by default, planner summary, one obstacle → one change applied as a task, a block or a rule change, copy as text.
- Across: onboarding (four steps, remembered on the server), search, keyboard shortcuts, sync states, offline banner, JSON backup and atomic import, Markdown export, account deletion, configurable day start, optional daily Web Push reminder with counts only.

Stack: React 19 + Vite, Hono API on Node, Postgres with forced row level security, shared TypeScript core with the rules engine. Roughly 500 automated tests. Documentation is in German (`docs/`), code and UI in English.

## The problem

It works and it has many features, but it does not feel finished or thought through. The owner's words: "Die App fühlt sich einfach noch nicht fertig an. Nicht so wirklich richtig durchdacht." Features arrived in rounds; each one is defensible on its own; the whole does not yet read as one deliberate product. Likely symptoms, to be confirmed or refuted by you: too many small controls per screen, concepts (habit, task, block, main commitment, note, review) that are related in the data model but not in the user's head, copy that explains instead of guides, no strong opinion about the daily ritual, secondary features with the same visual weight as the core, and an aesthetic that is pleasant but not yet characterful.

## What to deliver

Write Markdown. Be specific: reference files and screens, quote current copy when you change it, give exact orders and labels. Prefer one recommended decision over three options. No generic advice about habit apps.

1. **Diagnosis** – the ten most important reasons it does not feel finished, each with evidence from the files (file path, what you saw) and the user moment where it hurts.
2. **Product thesis for the update** – one sentence that the whole app can be checked against; the intended daily ritual (morning, in the moment, evening) and weekly ritual, each in a few lines; three things the app will deliberately not do.
3. **Information architecture** – destinations and their names, what lives where, what gets merged, cut or demoted. Show the before/after as a table. Be explicit about the relationship between habits, blocks, tasks, main commitment and notes, and how the UI should make that relationship obvious.
4. **Screen by screen** – for Today, Habit detail, New habit, Plan, Notebook, Review, Onboarding and Settings: the order of sections, the single primary action, the states (first run, normal day, everything done, offline, error), and the copy. Phone first, then what changes on desktop.
5. **Interaction and visual system** – which components to consolidate (there are many ad-hoc buttons, badges and rows), type scale, spacing, card hierarchy, use of colour (state colours are teal/green/red/grey-dashed/violet), motion, and how the Glass style can gain character without losing legibility. Reference `apps/web/src/design/app.css` and `drafts/`.
6. **Copy guide** – tone, vocabulary for states and actions, forbidden words, and twenty example strings replacing current ones (quote the originals).
7. **Feature decisions** – a keep / change / cut / merge / add table with one line of rationale each. At most five additions, each clearly connecting existing parts. Say what should be removed; a finished product is partly defined by what it leaves out.
8. **Roadmap** – three releases, each shippable on its own, with acceptance criteria per item and an effort estimate (S/M/L). Release 1 should be the smallest set that makes the app feel finished.
9. **Risks in your own proposal** – what could make it worse, and how to check early.
10. **Questions for the owner** – at most ten, only where the answer changes the design.

## Where to look first

If you can only read a few files, read them in this order:

1. `README.md` – feature list and repository layout.
2. `docs/02-entscheidungen.md` – every design decision so far (D1–D59, German). Many of your proposals will touch these; say which ones you overturn and why.
3. `docs/00-phasenplan.md` – definitions of periods, states and streaks (German, section "Definitionen"). These rules are the heart of the app; do not propose anything that contradicts them without saying so.
4. `drafts/today-v2.html` and `drafts/entwuerfe-runde-2.html` – the design mockups the owner chose from.
5. `apps/web/src/features/today/TodayPage.tsx`, `habits/HabitDetailPage.tsx`, `habits/NewHabitPage.tsx`, `plan/PlanPage.tsx`, `notes/NotebookPage.tsx` and `notes/NoteEditor.tsx`, `review/ReviewPage.tsx`, `onboarding/WelcomePage.tsx`, `settings/SettingsPage.tsx` – the screens.
6. `apps/web/src/design/app.css` and `apps/web/src/design/components.tsx` – the visual system.
7. `packages/core/src/engine.ts` and `packages/core/src/text.ts` – how rules are evaluated and phrased.
8. `apps/api/src/routes/today.ts` – everything Today knows.
9. `docs/qa-report-*.md` – what was reviewed, found and fixed in thirteen rounds; useful for seeing how the app grew.

## How your answer will be used

The engineer will turn your proposal into an implementation plan and build it in phases, keeping the test suite green. Anything you leave vague will be decided by the engineer; anything you state precisely will be built as stated. Where you overturn a documented decision, name it, so the decision log can be updated honestly.
