# Thread — senior product design review

**To:** the engineer implementing the next product pass  
**Scope:** read-only review of the shipped React/API/core code, product definitions and decisions, the two requested drafts, and QA reports 1–12. This is a proposal, not a change to app code.

## 1. Diagnosis — ten reasons Thread does not yet feel finished

1. **Today has a strong agenda but no single next move.** `apps/web/src/features/today/TodayPage.tsx:154-169, 254-267` renders a main commitment, every block, due tasks, “+ Add block,” and up to three block actions, while `apps/web/src/features/today/TodayPage.tsx:321-360` puts check-ins and a reset beside them. The screen offers many equally small taps rather than a clear lead action. **Hurts when:** opening the app between activities on a phone and trying to answer “what do I do now?”
2. **The app’s connected objects are not explained at the point of use.** A block can carry a habit, task and note (`apps/web/src/features/today/TodayPage.tsx:239-252`); a task has separate completion and “Plan” actions (`apps/web/src/features/plan/PlanPage.tsx:716-745`); a note can become a habit, task or block (`apps/web/src/features/notes/NoteEditor.tsx:250-263`); Main Commitment can itself be a task (`apps/web/src/features/plan/PlanPage.tsx:161-191`). But the user must infer that completing a block does not check in the linked habit. **Hurts when:** the user finishes a scheduled “Walk” block but still sees a habit check-in open.
3. **Copy often explains rules instead of helping make the next decision.** `apps/web/src/features/today/TodayPage.tsx:114-116` says “Reminders never fill anything in – a day without a check-in stays ‘not logged’.” `apps/web/src/features/habits/HabitDetailPage.tsx:359-360` explains why a pause exists. `apps/web/src/features/habits/NewHabitPage.tsx:204-206` explains prospective rule semantics in a paragraph. These are honest, but accumulate to a manual. **Hurts when:** a new user is trying to start, or an existing user is already clear on a state and wants to act.
4. **The daily ritual is scattered across Today, Plan, Notebook and Review.** The sequence exists—main commitment, timed blocks, habits, reminders, close day, Tomorrow after 18:00—but Today puts the note button in its header (`apps/web/src/features/today/TodayPage.tsx:35-44`), evening planning in a conditional card (`apps/web/src/features/today/TodayPage.tsx:120-127, 507-525`), and the weekly ritual behind a bottom link (`apps/web/src/features/today/TodayPage.tsx:123-127). **Hurts when:** starting the morning, an unfinished check-in comes due, or closing the day; there is no explicit “first / next / finish” choreography.
5. **Secondary actions compete with the core habit action.** A compact Today row exposes build logging, “Not today,” quit check-in, reset, and urge logging (`apps/web/src/features/today/TodayPage.tsx:341-360`, `apps/web/src/features/habits/CheckinControls.tsx:36-65`, `apps/web/src/features/habits/QuickReset.tsx:32-47`). Reminders and a backup prompt can also occupy the same day surface (`apps/web/src/features/today/TodayPage.tsx:398-464`). **Hurts when:** the user wants one honest check-in and is faced with controls for record correction, urges, planning and export discovery.
6. **Plan is an all-in-one console with a high action count.** It contains a week strip, Main Commitment, Projects & tasks, Blocks, Copy day, date navigation and per-task due/edit/drop/delete/plan controls (`apps/web/src/features/plan/PlanPage.tsx:25-71, 76-105, 504-635, 681-789`). Source-level count: **3** section headers, **43** button/link JSX affordances, **20** input/select/textarea controls (**63** total; branch alternatives included). **Hurts when:** on a narrow screen, adding one task or time block amid the surrounding planner controls.
7. **Habit detail buries the immediate check-in in a long record page.** `apps/web/src/features/habits/HabitDetailPage.tsx` is **613 lines**; its order is rule/edit/archive/delete, three stats, reset, connections, Today check-in, pause, history, entries, charts, versions (`apps/web/src/features/habits/HabitDetailPage.tsx:83-237`). Source count: **6** section headers, **27** button/link affordances + **13** form controls (**40** total, including conditional branches). **Hurts when:** opening the habit for a quick check-in and needing to scan around management, links and history.
8. **Onboarding front-loads explanatory density and competing paths.** `apps/web/src/features/onboarding/WelcomePage.tsx:49-79` introduces four destinations and four loop steps; `:110-139` offers examples, “Write my own rule,” and another private-commitment explanation. Source count: **9** headings, **12** button/link affordances + **2** form controls (**14** total, across four steps). **Hurts when:** a first-time user wants to do something useful before understanding the entire system.
9. **The visual system has many local variants but little signature.** `apps/web/src/design/app.css` declares 7 button selectors (`.btn` plus six modifiers), 5 badge selectors and 11 row/list families, 17 distinct font-size values, 75 distinct padding/margin/gap declarations and 18 border-radius values. Glass is a polished surface treatment, but repeated translucent cards, small uppercase section labels and neutral white primary actions flatten hierarchy. **Hurts when:** scanning a long page on phone; the app is pleasant but the system does not yet make “act now,” “record,” and “reference” feel different.
10. **Settings puts unrelated controls in one long scan path.** `apps/web/src/features/settings/SettingsPage.tsx:19-69` renders planning settings, reminders, data tools, keyboard shortcuts, account/sign-out and replay-introduction sequentially. The top-level page has no section navigation; only the shortcuts/account areas have labels, while reminders/data are embedded components. This keeps unlike controls in one scan path. **Hurts when:** someone opens Settings to change a planning day or reminder and must scan past unrelated data/account controls to find the right place; the page feels like a catch-all rather than a set of manageable settings.

**Hypotheses:** Too many small controls: **confirmed**, especially Today, Plan, habit detail, and new habit. Concepts related in data but not in the user’s head: **confirmed**; links exist, but their meanings and independent completion records are not consistently explicit. Explanatory rather than guiding copy: **confirmed**, though necessary honesty copy must remain at the moment it matters. No strong daily ritual: **mostly confirmed**—D41 gives a useful order but not a consistent morning / in-the-moment / evening prompt. Secondary features at core visual weight: **confirmed**. Pleasant but characterless: **confirmed**—D3b is attractive, but monochrome primary buttons, repeated glass cards and a dense generic system dilute identity.

**Evidence size / source density:** `apps/web/src/features/today/TodayPage.tsx` 560 lines (7 section-label occurrences; 28 button/link affordances + 1 form-control JSX = 29); `apps/web/src/features/habits/HabitDetailPage.tsx` 613 (6; 27 + 13 = 40); `apps/web/src/features/habits/NewHabitPage.tsx` 221 (1; 10 + 3 = 13); `apps/web/src/features/plan/PlanPage.tsx` 793 (3; 43 + 20 = 63); `NotebookPage.tsx` 113 (0 local section labels; 4 + 0 = 4); `apps/web/src/features/notes/NoteEditor.tsx` 329 (0 local section labels; 17 + 2 = 19); `apps/web/src/features/review/ReviewPage.tsx` 375 (4; 8 + 8 = 16); `apps/web/src/features/onboarding/WelcomePage.tsx` 241 (0 `.section` labels; 9 headings; 12 + 2 = 14); `apps/web/src/features/settings/SettingsPage.tsx` 181 (2; 6 + 4 = 10). Counts are source JSX affordances, not a claim that all conditional branches display simultaneously. `apps/web/src/features/notes/NotebookPage.tsx` and `apps/web/src/features/notes/NoteEditor.tsx` are separate files but are a single navigable destination.

## 2. Product thesis

**Thread helps one person keep a self-written rule by making the next real action visible, recording only what they confirm, and turning one weekly obstacle into one concrete change.**

**Morning (Today):** choose or confirm one Main Commitment in Plan; see the day’s actual timed blocks; use “Start” only when starting a block. Do not require a morning check-in when no period is due.

**In the moment:** Today is the action surface. A block is time reserved; a task is work to finish; a habit check-in is evidence against a rule. They may link, but one never silently completes another. A reset is an optional in-the-moment support, not credit.

**Evening:** “Close the day” lists only open/uncertain things; it never resolves them. Offer the day note and tomorrow’s plan there, without auto-creating text, setting a commitment, or filling a check-in.

**Weekly:** Review shows closed scheduled periods with each denominator, the previous week without a verdict, and one prompt for obstacle → one change. Saving the change creates the chosen task/block or opens the selected habit’s rule editor; it remains prospective and explicit.

**Thread deliberately will not:**
- infer completion, fill a missed/unlogged check-in, award a Reduce credit before confirmation, or undo an over-limit result;
- score the user, moralize a lapse, promise health/hormone/dopamine outcomes, or claim to detect/block behavior;
- become a multi-user workspace, a task manager with automation, an encrypted vault, or a notification channel that exposes habit names (notifications remain counts only).

## 3. Information architecture

Keep four primary destinations and keep Review a weekly action, not a fifth primary tab. Rename no established destination; sharpen the labels’ job. Search, Settings and Review remain utility/secondary routes. The current shell already says Today / Habits / Notebook / Plan and exposes Review, Search, Settings (`apps/web/src/app/AppShell.tsx:15-21, 74-101`).

| Before | After (implement this) | Action |
|---|---|---|
| Today: agenda, habit check-ins, reminders, close day, backup reminder, note link | **Today — Do & check in**: Now / Next, due tasks, “To check in,” then “Close the day” | Keep D41 order; demote backup and fold tomorrow planning into close day |
| Habits: list, rule setup/history, pauses, reset, archive | **Habits — Rules & record**: list; detail defaults to current period and rule; “History & connections” collapsed below | Keep route and rule semantics; reduce detail’s first-screen burden |
| Notebook: all notes, journal, habit notes, editor, convert-to-task/habit/block | **Notebook — Notes & thinking**: list/filter and editor; conversion actions in a single “Turn this note into…” menu | Keep note as source material; progressive-disclose conversions |
| Plan: commitment, projects/tasks, blocks, week strip | **Plan — Decide what, then when**: Main Commitment → Tasks → Blocks; date/week context stays visible | Keep D44 order; collapse completed tasks and per-row administration |
| Review: weekly numbers, habits, plan totals, prior change, next change | **Review — One obstacle, one change**: numbers → what changed last week → make one next change | Keep secondary route and denominator rules |
| Settings: time, privacy, reminders, data, keyboard, account | **Settings — How Thread works**: time rules/privacy first; reminders (counts only), data/account after | Keep function; do not surface admin controls in daily ritual |

**Relationship model shown in UI:** A **habit** is a rule and its own check-in record. A **task** is an outcome to complete (optionally linked to a habit or note). A **block** reserves a calendar time, optionally linked to a task, habit and cue/note; Start/Done/Skip changes only block state. **Main Commitment** is one daily focus, either a task or free-text; when it points to a task, render one shared task identity and show the commitment pin as a reference, not a duplicate task. A **note** is thinking/source material; it can link to a habit, or produce a task; planning a block from it is a scheduling action, not another conversion state. A **review** is a week-level record and one explicit change, not a habit or task type. Add a short inline relation line wherever linked: “Block · reserves 09:00–09:30” / “Task · finish this” / “Habit · check in separately.” Preserve the existing distinction at `apps/web/src/features/today/TodayPage.tsx:138-139, 239-252`.

## 4. Screen by screen

Across every route: server owns timezone, week start, planning-day start, and period evaluation; do not derive Today or streak truth from the device clock. Offline drafts remain in memory only, with a visible warning and copy/retry path. Errors keep entered input and offer a route-local retry. No screen implies data was saved before server confirmation. Private names remain masked on secondary surfaces unless a supported opt-in explicitly reveals them; URLs/titles/notifications/logs remain name-safe. State that the label is display-only, not encryption.

### Today
**Order:** page title/date and compact sync state → optional active reset (private label only; never chosen action for a masked habit) → **Your day**: pinned Main Commitment, all blocks in chronological order with now-line, then Anytime today tasks → **Habits**: open check-ins first, completed collapsed → **Close the day**: open items and day-note link; Review link is secondary. Remove the standalone Reminders card: render an actionable past-day item under the matching habit only if the user expands “Earlier”; do not repeat “not logged” explanation on every visit. Keep no-backfill and no auto-fill truth where the action happens.

**Primary action:** the next due action only—“Start” for the next planned block if its time is current; otherwise first open check-in gets the one primary visual treatment. A missing commitment is an unobtrusive “Choose one thing” link into Plan, not another equal primary button.

**States/copy:** First run routes through onboarding (D45); no habits on Today after it: “No habits scheduled yet.” Normal day: show truthful status and links. Everything done: “Nothing is waiting for a check-in.” Do not call an unlogged but open period a completed day. Offline: preserve existing warning and add the affected-draft warning on any editable control. Error: “Today didn’t load. Try again.” plus Retry; do not show an empty-day state as if it loaded. If there are zero timed blocks, say “No blocks planned” and offer “Plan a block” in the agenda, not generic advice.

**Phone:** one column, buttons at least current 44px base; collapse done blocks under “Earlier today” only after explicit expansion, and keep Now/Next above the fold. **Desktop:** retain agenda left, check-ins right, close day below agenda (D41); no second copy of content.

### Habit detail
**Order:** back link → name, type, privacy label notice → current rule in one sentence + “What counts” → current period state and check-in controls → Reset plan only for Quit → collapsed “History & connections” containing pause, linked notes/tasks, periods, entries, stats and rule versions → archive/delete at bottom in danger section.

**Primary action:** the appropriate honest check-in (or explicit confirmed Reduce total); no “Reset?” competing with Kept/Broke. A lapse preserves exactly this copy: **“Rule broken. Streak reset. Your record stays. Pick your next move.”** followed by exactly one optional question, currently “What will you change before the next high-risk moment?” (`apps/web/src/features/habits/copy.ts:4-5`). Nothing else asks a question in that lapse response.

**States/copy:** first run links to “Create your first habit”; future-start page says “Starts [date]. Nothing is scheduled before then.” Normal: `pending`, `met`, `missed`, `not logged`, `paused` named distinctly. Everything done: “Checked in for this period.” Offline warning describes memory-only edits and offers copy; server error preserves form and Retry. Never equate block completion with habit completion.

**Phone:** show current rule/check-in and relevant reset before the fold; put history and destructive actions behind labelled disclosure. **Desktop:** retain readable rule and period history side-by-side where width permits; no extra controls solely for desktop.

### New habit
**Order:** three steps remain but each has one question: 1) Build / Reduce / Quit (private commitment remains optional, separate choice after type); 2) Name + rule fields + live rule sentence; 3) “What counts” example + start date + privacy disclosure + save. Move templates to an optional “Start from an example” list, not a second equal path beside four large choice cards. Show the discreteness caveat adjacent to the private-label field.

**Primary action:** “Continue” on steps 1–2; “Create habit” on step 3. **States/copy:** first run defaults start choice to server Today; normal edit retains fields; completed creation routes to detail. Error: “Couldn’t save this habit. Your entries are still here. Retry.” Offline: never say saved; warn drafts are memory-only and the draft may be lost on refresh. All fields remain editable examples, not programs.

**Phone:** one-column cards, step count plus a single bottom action; never show the full template grid and kind descriptions at once. **Desktop:** three type cards side by side; keep the form’s content width readable.

### Plan
**Order:** date/week navigation → Main Commitment → Projects & Tasks → Blocks in chronological order → Add project/task/block, each via one contextual disclosure. Keep D44’s “what then when” order. Keep Copy day in Blocks disclosure. Hide row-level Delete/Archive until Edit/more actions; preserve confirmation and Drop/Skip record choices.

**Primary action:** “Set today’s commitment” if absent; otherwise “Add task” when the task section is open or “Add block” when Blocks is open. One primary per active form; never all of Start/Done/Skip/Delete/Edit on a task row. **States/copy:** first plan “Choose one thing that matters today.” Normal displays calendar date (not planning date). Everything done: “All planned tasks and blocks have a recorded outcome.” Offline and error preserve edits, indicate memory-only/unsaved. Overlaps are advisory, never auto-resolved. Task completion, block completion, and habit check-in remain independent.

**Phone:** keep the week strip horizontally usable; Tasks and Blocks collapsed independently; use full-width task actions on demand. **Desktop:** week strip + content column; keep date navigation and labels, not more simultaneous actions.

### Notebook
**Order:** Notebook heading and “New note” → filter only when useful → notes list → selected editor → one “Turn this note into…” disclosure → conflicts. The note body remains the focus. Do not make “Make this a habit,” “Add as task,” “Plan a block,” and “Belongs to” four peer buttons.

**Primary action:** typing/autosave is the work; show “Saving… / Saved / Not synced” truthfully. **States/copy:** first run “Start with a note” (not “No notes yet” as a dead end); normal list and selected note; everything done is not applicable; offline says “Draft kept in memory on this device only. Copy it before closing.” Error retains both versions and offers “Retry save” or “Copy text.” Conflicts show both versions and ask for an explicit choice.

**Phone:** list and editor alternate as existing CSS intends; back-to-notes retains selection. **Desktop:** keep split list/editor, with editor dominant; avoid one card per action.

### Review
**Order:** week range and closed/open state → honest totals and denominator sentence → each habit’s state strip with discreet labels → previous-week totals/change → Plan outcomes → single obstacle/change form. No motivational score or ranking.

**Primary action:** “Save this week’s change.” **States/copy:** first week: “No closed periods yet. Your first review will appear when a scheduled period closes.” Open week must explicitly say pending periods are neither met nor missed. Normal/closed shows every rate with its denominator. Everything done remains counts, no celebratory grade. Offline/error retain form and clearly state not saved. Private names stay masked on Review; show only the discreet label, with no reveal control.

**Phone:** totals stack legibly; collapse habit cards, keep change form last. **Desktop:** summary and habit list may sit beside one another; keep change form full-width below.

### Onboarding
**Order:** 1) Today as action surface, 2) create one rule by example or write, 3) confirm planning zone/week start/day start (device zone is suggestion only), 4) honest states/privacy, then Today. Replace four explanatory cards with one demonstration of each relation and one concrete choice per step. Keep skip available without implying the account was configured.

**Primary action:** “Continue” until step 4; “Go to Today” last. **States/copy:** first run is the default; returning user sees only when explicitly requested. Completed onboarding routes Today; settings-save error stays on step and preserves choices. Offline warns that planning settings need server confirmation; do not mark onboarding complete. Keep English UI (D2).

**Phone:** one proposition and one primary action per step. **Desktop:** same content, centered; no additional overview column.

### Settings
**Order:** Planning day (time zone, week start, day starts at) → privacy and display-label disclosure → Daily reminder (counts only) → Your data (backup/export/import/delete) → shortcuts → account/sign-out → replay introduction. The “display setting, not encryption” sentence must be adjacent to the toggle.

**Primary action:** “Save settings” when dirty; reminder has its own “Save reminder” inside its section. **States/copy:** first run settings are explicit defaults, never silently replaced by detected zone. Normal shows server values. Everything done is not applicable. Offline warns unsaved values exist only in memory; errors retain edits and Retry/Reload latest distinguishes conflict from transport failure. Reminder unavailable without VAPID says not configured; no sensitive content in notification preview.

**Phone:** sections as disclosure rows, fixed-size controls, destructive account deletion separated. **Desktop:** two-column grouping (planning/privacy left, data/reminders right) without changing sequence or meanings.

## 5. Interaction and visual system

**Consolidate actual CSS/component variants.** Keep `Card`, `Button`, `Badge`, `Banner`, `Field`, `PageHead`, `EmptyState` from `apps/web/src/design/components.tsx:3-65`; stop bypassing them with raw `.btn` anchors/buttons across feature files. Standardize button variants to primary, quiet, destructive; remove the unused visual accent from normal actions or reserve it only for the reset entry point. Reduce seven button selectors (`apps/web/src/design/app.css:202-257`) to three semantic intents plus size. Standardize five badge selectors (`apps/web/src/design/app.css:260-286`) and status badges into one accessible state component; type labels (Build/Reduce/Quit) are not result states. Consolidate row families `.habit-row`, `.task-row`, `.plan-block`, `.note-item`, `.rem`, `.kv`, `.periods`, `.entries`, `.versions` to three patterns: action row, linked record row, history row. Do not force them into one identical card.

**Type scale:** replace 17 hard-coded font sizes (`apps/web/src/design/app.css:145-185, 202-254, 260-268, 336-371` and onward) with 6 named values: 12 metadata, 14 body-small, 16 body, 20 section title, 28 page title, 40 key number. Minimum normal readable content 14px; 12px only metadata with sufficient contrast. The current 9.5–13px clusters make the interface feel fussy. Keep body 16px on phone; 15px desktop only if verified.

**Spacing/radii:** current 75 distinct padding/margin/gap values and 18 radius declarations make rhythm ungoverned. Use a 4px base scale (4/8/12/16/24/32) and 3 radii (8 input, 14 card, pill); preserve 44px minimum tap target, and increase the current `.btn-sm` 34px minimum (`apps/web/src/design/app.css:251-255`) to 40px when used as a touch action. Section margin 24px, card gap 12px. No inline one-off spacing unless a measured exception.

**Card hierarchy:** Today gets one filled / high-emphasis Main Commitment or Next action surface, quiet outlined blocks, and a single flat habit list; avoid every row being `.glass.card`. Habit history is low emphasis, destructive actions separated. Review totals use state marks, not four glossy tiles. Draft B `.vb` already combines gradients, soft glass and distinctive “now” line (`drafts/entwuerfe-runde-2.html:124-139`); `drafts/today-v2.html:134-205` demonstrates agenda order. Keep those structures, not every surface elevation.

**Colour semantics (never colour alone):** Build success is green; met/recorded action is teal; missed is red; not logged grey + dashed; pending violet outline. Current tokens/selectors in `apps/web/src/design/app.css:19-37, 794-833, 886-902` already encode this. Keep words/icons/shape with every colour and maintain a textual legend on history/review. Violet is not “good” or success; use it for pending/quiet focus. Green does not mean health or moral success. Avoid red for overdue tasks if red is reserved for a confirmed missed result; use amber “overdue” text and icon instead.

**Motion and Glass:** keep the background mesh (`apps/web/src/design/app.css:85-95`), `.glass` fallback and reduced-transparency rules (`apps/web/src/design/app.css:97-118`), and reduced-motion reset (`apps/web/src/design/app.css:119-126`). Add only 120–180ms opacity/position transitions for disclosure/selection, no bounce, streak celebration or progress animation. Give Glass character with one restrained violet→teal edge/highlight on the current action, stronger active-tab marker and a distinctive Thread wordmark/shape—not more blur or glows. Maintain opaque contrast-tested surfaces for text, OS reduced-transparency support, and validate real-device contrast; current QA explicitly says visual contrast/layout on devices is unverified (`docs/qa-report-12.md:37-40`).

## 6. Copy guide

**Tone:** direct, calm, specific, nonjudgmental. State what the record says; name the next action; explain consequences only at decision time. Use sentence case, verbs, plain English, and “you” sparingly. Separate “not logged” from “missed” and “pending.” Use “habit” for the rule/record, “task” for work, “block” for reserved time, “Main Commitment” only for one daily focus, “note” for text, “weekly review” for reflection. Do not call all six “goals” or “commitments.” Every rate names a denominator. Do not promise detection, privacy through encryption, or automatic results.

**Forbidden:** shame, “clean streak,” purity/score language, dopamine/hormone/health claims, claims that Thread detects or blocks behavior, euphemisms that turn `not_logged` into success, or notification names/content. After a lapse show exactly the required fixed sentence and exactly one optional question; do not add a second “what now?” prompt.

| Current exact UI copy (verbatim source) | Replace with |
|---|---|
| “Reminders never fill anything in – a day without a check-in stays “not logged”.” — `apps/web/src/features/today/TodayPage.tsx:114-116` | “Nothing is recorded until you check in.” |
| “Nothing planned for today” — `apps/web/src/features/today/TodayPage.tsx:142` | “No blocks planned yet” |
| “Give the day a shape: one main commitment, a few blocks.” — `apps/web/src/features/today/TodayPage.tsx:142-146` | “Choose one thing to focus on, then add time if it helps.” |
| “Nothing scheduled today” — `apps/web/src/features/today/TodayPage.tsx:312` | “No habits are due today.” |
| “Everything scheduled today has a check-in.” — `apps/web/src/features/today/TodayPage.tsx:323-325` | “All habits due today have a check-in.” |
| “Close the day” — `apps/web/src/features/today/TodayPage.tsx:478-480` | “Still open” |
| “A day without a check-in stays “not logged” – it never counts as done, and nothing is filled in for you.” — `apps/web/src/features/today/TodayPage.tsx:499-501` | “Open periods stay unlogged until you record them.” |
| “Reset plan active · {reset.habit.name}” — `apps/web/src/features/today/TodayPage.tsx:533-538` | “A reset plan is open” (show private label only; no action text off the habit page) |
| “Edit rule” — `apps/web/src/features/habits/HabitDetailPage.tsx:103-108` | “Change rule” |
| “current streak · verified” — `apps/web/src/features/habits/HabitDetailPage.tsx:148` | “Verified streak · {N} scheduled periods” (period type and denominator explicit) |
| “No entries in this range.” — `apps/web/src/features/habits/HabitDetailPage.tsx:203-206` | “No check-ins in this period.” |
| “Why this matters to me (optional)” — `apps/web/src/features/habits/HabitDetailPage.tsx:271` | “Why I chose this rule (optional)” |
| “Make the rule readable in one sentence” — `apps/web/src/features/habits/NewHabitPage.tsx:94` | “Write one clear rule.” |
| “Credit only after you confirm the total.” — `apps/web/src/features/habits/NewHabitPage.tsx:15` | “Reduce counts as met only after you confirm a total at or below the limit.” |
| “The one thing that makes today a success” — `apps/web/src/features/plan/PlanPage.tsx:184-190` | “One thing I want to move forward today” |
| “No open tasks yet – add one below or write a line.” — `apps/web/src/features/plan/PlanPage.tsx:173` | “No open tasks. Add a task below or write a Main Commitment.” |
| “A note can become a habit later. Start with whatever is on your mind.” — `apps/web/src/features/notes/NotebookPage.tsx:67-69` | “Write what is on your mind. Link it to a habit or task when useful.” |
| “Not synced: {failure}. Your text is kept in memory – refreshing or closing this tab will lose it.” — `apps/web/src/features/notes/NoteEditor.tsx:200-205` | “Not synced. This draft is in memory only and will be lost if you close or refresh. Copy it or retry.” |
| “This week is still open: pending periods are neither met nor missed yet. Numbers settle when the week closes.” — `apps/web/src/features/review/ReviewPage.tsx:62` | “Week still open. Pending periods are not included as met or missed.” |
| “A private place for rules you keep, the plan around them, and an honest record of how it went.” — `apps/web/src/features/onboarding/WelcomePage.tsx:50` | “Set a rule. Make room for it. Record what happened.” |

The lapse copy is **not** a copy-edit option: preserve exact required sentence from `apps/web/src/features/habits/copy.ts:4` and one optional question only, from `apps/web/src/features/habits/copy.ts:5` or owner-approved equivalent—not both. The prescribed fixed English sentence replaces German D0-era wording; it preserves D19’s one optional reflection and D2’s English UI.

## 7. Feature decisions

| Decision | Features | Rationale / implementation |
|---|---|---|
| Keep | Honest period engine, late entries, pauses, explicit Reduce close, prospective rule versions, archive/restore, private labels, review denominators, note conflicts, block/task distinction | These are Thread’s core trust contract; do not simplify by hiding state meaning. |
| Change | Today action hierarchy; habit detail ordering; Plan task/block controls; onboarding; copy; visual tokens | Reduce competition and explanation while preserving existing records and all explicit actions. |
| Cut | Separate Reminders card on Today; backup reminder on Today; standalone “Tomorrow” card at 18:00; redundant explanation repeated after every status | Move relevant action to “Close the day” or Settings. No data or capability is removed. **D54 is intentionally overturned only for the Tomorrow card; D57 is intentionally overturned for the Today backup prompt.** |
| Merge | Note conversions into one “Turn this note into…” control; linked-task Main Commitment as one identity; pause/history/stats/connections into “History & connections”; daily note and tomorrow look-ahead into Close the day | Makes relationships legible and quiets peripheral actions without merging their underlying records. |
| Add (4 total) | 1) “Next action” selection on Today based on current schedule; 2) explicit relation labels on linked block/task/habit/note; 3) accessible action overflow for task/block secondary actions; 4) one-line display-only privacy explanation near all privacy toggles | Each connects existing data: agenda→actions; block→habit/task; record rows→existing editing; label setting→masking. No detection or automation. |

**Removed:** no stored features, records, or routes. Remove only redundant Today backup/tomorrow/reminder presentation, repeated instructional paragraphs, and peer-level secondary buttons; underlying backup remains under Settings and Tomorrow remains available through Plan. Do not remove Notifications settings; they remain counts only.

## 8. Roadmap

Effort: S = ≤2 engineering days, M = 3–5, L = 6+ for one engineer including tests; estimates exclude external service/device availability.

### Release 1 — Make the core day feel finished (smallest complete set)
1. **Today hierarchy and copy** — M. Keep D41 structure; simplify top summary, emphasize one next action, move day note and tomorrow planning into Close the day, remove Today backup prompt and separate reminder card. **Acceptance:** normal day has one visually dominant action; no more than one primary action above the fold; late/no check-in remains `not logged`; no automatic fill; all actions still reachable; private reminders show display label only; phone and desktop order match.
2. **Core copy contract and states** — S. Apply guide to Today, CheckinControls, AfterLapse, shared loading/error/offline states. **Acceptance:** exact required lapse copy; one optional question; honest pending/not-logged/missed; Reduce needs explicit confirmation; every displayed rate has a denominator; errors never replace real content with empty states.
3. **Token and component pass** — M. Consolidate CTA/badge/state/row variants and responsive touch targets. **Acceptance:** documented 6-step type scale and 4px spacing scale; 44px primary touch controls; status meaning readable without colour; reduced-motion/transparency and blur fallback preserved; visual contrast manually checked on phone and desktop.
4. **Release verification** — S. Run existing tests and owner device walk-through. **Acceptance:** all existing suite/live UI checks pass; PWA offline shell never serves API data; offline draft warning says memory only; real-device phone + desktop pass recorded, and unresolved service tests called out rather than scored as complete.

### Release 2 — Make relationships self-evident
1. **Habit detail progressive disclosure** — M. Move Today/check-in directly below rule; collapse history/connections/management. **Acceptance:** check-in reachable without scrolling on typical phone when content is short; history still lists exact period states and rule versions; all destructive actions retain confirmation.
2. **Plan progressive disclosure** — M. Keep Main → Tasks → Blocks; move Edit/Delete/Archive to per-row menu, preserve Drop/Skip and confirmation. **Acceptance:** one primary per open form; task, block and check-in states demonstrably independent; date controls remain usable at 320px.
3. **Notebook “Turn into” menu and relation labels** — M. **Acceptance:** note-to-habit/task/block stays idempotent and linked; no duplicate task from retry; conflict retains both versions; no auto-generated note contents.
4. **Onboarding reduction** — S. Four decisions, no repeated explanatory wall. **Acceptance:** server remembers completion across devices; defaults never apply a device zone silently; offline cannot mark setup done.

### Release 3 — Character and polish
1. **Glass character pass** — M. One active accent, clear surface roles, stronger wordmark, restrained use of blur. **Acceptance:** content contrast tested across gradient extrema and opaque fallback; reduced-transparency setting remains legible; no new status semantics encoded only by colour.
2. **Motion/focus/touch audit** — S. Standardize state transitions and focus. **Acceptance:** keyboard focus remains visible, route focus and skip link work, reduced motion removes animation, primary controls meet chosen target size.
3. **Real-device PWA and notifications validation** — M. **Acceptance:** push contains counts only; no private names or note content; no notification when no work is open; service worker caches no API; VAPID unavailable state is clear. Push remains optional and delivery claims are limited to what is tested.

## 9. Risks and early checks

- **Privacy boundaries across relations/reminders:** test serialized API DTO and DOM snapshots with a distinctive sensitive habit name; inspect browser title, URLs, push payloads and server logs. Do this before any visual release.
- **“One primary action” could obscure the user’s own choice:** test a day with no commitment, one active block, overdue task and pending habit; ensure the hierarchy changes from state, not arbitrary preference, and no action is auto-completed.
- **Reduce streak/credit drift from copy changes:** run engine + API tests for unconfirmed total, exactly-at-limit, over-limit, closed vs pending. UI must name denominator, and over-limit remains final.
- **D58 definition mismatch:** `docs/00-phasenplan.md` originally defines a day closing at midnight, while D58 deliberately implements a configurable planning-day start. State explicitly that the shipped D58 extension supersedes the original 00:00 default while preserving calendar-date semantics in Plan; ask owner to validate night-time interpretation before rollout. Never let client timezone own evaluation.
- **Habit-detail disclosure may hide important recovery tools:** usability test Quit reset, pause and late log paths; keep “Need a reset?” available from its own page and Today’s permitted entry point.
- **Glass contrast / OLED / reduced-transparency:** capture phone screenshots against each gradient zone; test real OS reduced transparency, 200% text zoom, direct sunlight and low-end rendering. Existing QA says this is not verified.
- **Touch action menu can add taps:** measure task completion, skip, edit and delete paths on 320–430px screens; keep frequent Start/Done/Skip exposed for current block only.
- **Memory-only offline drafts are fragile:** airplane-mode test for note, settings and habit creation; verify warning precedes input and copy remains possible. Do not imply a background draft save.
- **Change proposal overruns established design decisions:** the only intentional decision-log reversals are D54 and D57 below; all other behavioral definitions remain intact. Preserve D41/42/44/45/49/55/56/58/59.

## 10. Questions for the owner

1. Is Main Commitment always one daily focus, or should it be allowed to stay unset without a daily nudge? (This changes Today’s primary-action rule.)
2. Does the owner want “Start” on a planned block, or is a scheduled time plus Done/Skip enough? (Changes Today action density.)
3. Should the planning day remain configurable to 05:30 under D58, and is a 04:00 default acceptable? (Changes every period/date boundary.)
4. Should the existing “show private names” opt-in extend to Review/search, or should those surfaces remain masked regardless? (Changes privacy controls and review affordance.)
5. Does “offline” mean only in-memory drafting with explicit copy/retry, or is a later persistent encrypted local draft a product requirement? (Would change the data/security model.)
6. Should Daily reminder remain opt-in Web Push, or should the shipped product avoid push entirely? Either way, any notification content remains counts only.
7. Can a Main Commitment that references a task be visually one object with two labels, or should the task stay independently visible in the task list? (Changes duplication model.)
8. Is “Reduce” plain-language enough for the app’s English audience, or should the UI use a clearer display term while keeping the internal kind? (Changes every type label and template.)

## Decision log: retained vs overturned

**Explicit reversals (only these two):**
- **D54 — daily-note placeholder, “Why this matters to me” for Build/Reduce, and “Tomorrow” card after 18:00.** Keep the note placeholder verbatim as a prompt and retain the reason field; overturn only the separate Tomorrow card, folding tomorrow’s glance into “Close the day.” Reason: avoid a fifth competing Today section and make evening a clear close ritual. D54’s other pieces (“Why this matters to me” and no prefilled note text) remain.
- **D57 — backup reminder on Today after the workspace is at least two weeks old and this device has had no JSON export for 30 days (or ever); tracking is local to the browser.** Overturn the Today prompt; retain device-local last-export tracking and export access under Settings. Reason: backup is maintenance, not today’s next action, and it adds a non-core prompt.

**Decisions that govern the proposal:** D2 English UI; D3 dark cards/four destinations; D3b selected colorful Glass with fallback/reduced transparency; D4 server planning zone/week start defaults; D5 private-safe identifiers/title/URLs/logs; D19 exactly one optional lapse reflection; D20 masks reset action; D25 Review is secondary, not fifth primary destination; D26 archive semantics; D27 private search by label only; D29 shortcuts; D30 templates as editable prefills; D31 limited passive review nudge; D32 lazy loading; D35 pauses are not scheduled; D36 no “Private” badge on masked names; D38 deletion safeguards; D39 error boundary; D40 delete confirmation; D41 Today agenda-first order; D42 purpose hints; D43 passive reminders/no auto-fill; D44 Plan order; D45 four-step remembered onboarding; D47 logout warns for drafts; D48 separate detail editing; D49 neutral prior-week comparison; D50 calendar history; D51 no silent update; D52 focus/backup-local metadata; D53 visible-only review copy; D54 note placeholder/reason retained; D55 block ≠ habit check-in; D56 future start dates; D58 server-authoritative configurable planning day; D59 optional counts-only push. D1 and D6–D18, D21–D24, D28, D33–D34, D37, D46, D48, D52 and D53 remain unchanged where applicable. D8 hosting choice remains open.

**Hard constraints explicitly preserved:** no auto-filled states; unlogged remains not logged; recorded miss breaks streak; quiet day only stops/does not extend it; Reduce credit only after owner confirms total; over-limit final; every rate names denominator; no shame/purity/health/dopamine/hormone/detection/blocking claims; lapse fixed wording plus exactly one optional question; private names masked on secondary surfaces by default, supported opt-ins explicitly bounded, and display-label-not-encryption disclosure; server authority for timezone/week start/day start/period evaluation; drafts offline in memory only with warning; single user, English, dark Glass, PWA, phone + desktop; push notifications are counts only. No other D-decision or definition in `docs/00-phasenplan.md` is contradicted: D54 and D57 are the only deliberate reversals, and the phase plan’s midnight default is explicitly extended by D58 while Plan calendar dates stay unchanged.

## Verification record

- Required files were present: README, decisions D1–D59, phase-plan definitions, both requested drafts, all eight screen files plus `apps/web/src/features/notes/NoteEditor.tsx`, app CSS/components, engine/text, Today API route, QA reports 1–12, router and shell.
- Read source files in requested order; inspected router/shell and key check-in/reset/privacy components for cross-screen behavior. No app files were modified; app was not run and dependencies were not installed.
- Measured screen line counts and source JSX affordance counts listed in Diagnosis. CSS counts use unique selector names for button/badge/row families and unique literal `font-size`, `padding`/`margin`/`gap`, and `border-radius` declarations in `apps/web/src/design/app.css` (not computed browser styles).
- All quotations in the Diagnosis and copy table were checked against exact source lines during review; citations point to repo-relative paths and line numbers.
- Caveat: no real browser/device visual inspection was possible; report evidence is code and the QA report’s stated verification limits. Verify privacy masking and supported opt-ins end-to-end with test fixtures before release.
