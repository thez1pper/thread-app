# Update plan from the outside review (2026-11-27)

Source: `uploads/thread-review.md` (external senior product design review, answering `docs/brainstorm-brief.md`). This plan is what the engineer will build, in three releases. Each release ships on its own with the test suite green.

**Status (2026-11-27):** Release 1 shipped in `9efaa28` (D60–D62, `qa-report-13.md`); Release 2 in `9ea6c9f` (D63–D67, `qa-report-14.md`); Release 3 in the commit after it (D68–D69, `qa-report-15.md` – its third item, the real-device pass, is the owner's checklist in that report).

## Verdict on the review

Accepted as the direction. Its diagnosis matches the owner's feeling and the code: too many equal-weight controls, relations between habit / task / block / commitment / note not spoken at the point of use, copy that explains instead of guides, no choreography for the day, a visual system with many local variants and little signature. The product thesis is adopted verbatim:

> Thread helps one person keep a self-written rule by making the next real action visible, recording only what they confirm, and turning one weekly obstacle into one concrete change.

### Decisions the update overturns (named, as promised)

| Decision | What changes | Why |
|---|---|---|
| D54 (part) | The separate "Tomorrow" card after 18:00 goes; tomorrow's glance lives inside the evening section | one evening section instead of a fifth competing block on Today |
| D57 | No backup prompt on Today; the device-local "last export" note stays in Settings | maintenance is not today's next action |
| D41 (amended) | Today keeps agenda → habits, but "Reminders" and "Close the day" merge into one **Still open** section that also carries the day note and tomorrow's glance | three sections instead of five; the evening ritual gets one place |
| D43 (amended) | Passive reminders remain passive; "yesterday without check-in" and "pause ends" move into Still open as single lines | same rule, quieter surface |

Everything else in the decision log stands (D1–D59). The phase plan's "day closes at 00:00" remains the default; D58 extends it, as the review notes.

### Where the plan deviates from the review

- **Button intents:** four, not three – primary, secondary (outlined), quiet (text), destructive – plus the accent reserved for the reset entry point. Merging secondary and quiet would flatten rows that need both.
- **Review privacy:** the explicit "Show N private (masked)" control stays unless the owner decides otherwise (question 2). The specification allows explicit reveal; the review proposed removing it.
- **"Start" on blocks:** kept, but only the current or next block shows it; other open blocks show Done / Skip after expansion (question 3 covers the commitment prompt, not this).
- **Type scale:** the six named sizes are adopted as tokens; a few metadata labels (week strip, legend) may sit at 12px with sufficient contrast rather than 14px.

## Release 1 – make the core day feel finished

1. **Today hierarchy** – M
   - Summary line under the date stays; the title area loses the note button (it moves into Still open).
   - **One primary action rule:** exactly one visually primary control above the fold, chosen from state: the current/next block's "Start" when its window is now or next, otherwise the first open habit's check-in. Everything else is secondary or quiet. The missing Main Commitment is a quiet "Choose one thing" link, not a button.
   - **Your day:** pinned Main Commitment (filled surface when set, quiet when not); blocks as quiet outlined rows; done and skipped blocks collapse under "Earlier today"; relation lines on every linked block: "habit · check in separately", "task · finish this", note as cue.
   - **Habits:** one flat list, no card per row; done ones collapsed; reset and urge entry points only on quit rows, as quiet actions.
   - **Still open** (replaces Close the day + Reminders): open check-ins, open blocks, due tasks, yesterday without a check-in (link to the habit), pause ending, open review, day note link, and from 18:00 one line for tomorrow with "Plan tomorrow". No backup prompt. One honesty sentence, once.
   - Overdue tasks switch from red to amber (red stays reserved for a confirmed miss).
   - Acceptance: a normal day renders exactly one `.btn-primary` above the fold; all previous actions reachable; masked habits show label only; tests updated; live UI passes with console capture.
2. **Copy contract** – S
   - Apply the review's replacement table where the strings exist (Today, Habits, New habit, Plan, Notebook, Review, Onboarding); lapse sentence and the one question unchanged; "Close the day" → "Still open"; "Edit rule" → "Change rule"; "Reset plan active · {label}" → "A reset plan is open · {label}".
   - Acceptance: forbidden-word scan clean; every rate still names its denominator; tests updated.
3. **Tokens and components** – M
   - CSS variables for type (12 / 14 / 16 / 20 / 28 / 40), spacing (4 / 8 / 12 / 16 / 24 / 32) and radii (8 / 14 / pill); literal font sizes mapped onto the scale; `.btn-sm` touch height 40px; secondary/quiet/destructive intents named in `components.tsx`; a single `StateBadge` for period states (kind badges stay separate); row families reduced to action row, record row, history row (class names kept for tests, styles shared).
   - Acceptance: no font size below 12px; primary controls ≥ 44px tall on phone; reduced-motion and reduced-transparency rules intact; builds and live UI green.
4. **Verification** – S: full suite, smoke, live UI, build; `qa-report-13.md`.

## Release 2 – make relationships self-evident

1. Habit detail: rule → check-in → reset (quit) → "History & connections" collapsed (pauses, links, periods, entries, stats, versions) → danger zone last. "Starts [date]" and "Checked in for this period" states.
2. Plan: one primary per open form; per-row overflow menu for Edit / Delete / Archive; Drop / Skip stay visible; completed tasks collapsed; Copy day inside the Blocks disclosure.
3. Main Commitment that points at a task is one identity: pinned on Today, marked in the task list, never duplicated in "Anytime today".
4. Notebook: one "Turn this note into…" disclosure (habit, task, block, belongs to); editor stays dominant.
5. Onboarding: one proposition and one primary action per step; relation demonstration instead of four cards.

## Release 3 – character and polish

1. Glass character: one violet→teal edge on the current action surface, stronger active tab, a wordmark; less blur, not more.
2. Motion and focus audit: 120–180 ms disclosure transitions only; focus visible everywhere; route focus and skip link verified.
3. Real-device pass by the owner: contrast on the gradient extrema, reduced transparency, 200% zoom, push delivery with real keys. Recorded in a QA report, unresolved items named, not scored.

## Owner questions that change the design (asked before Release 1)

1. Kind label "Reduce": keep, or display as "Limit" (internal kind unchanged)?
2. Review: keep the explicit "Show N private (masked)" control, or mask always?
3. Main Commitment when unset: quiet link (recommended) or a morning prompt?

All other review questions are answered by existing decisions: Start stays on the current/next block; day start default stays midnight, configurable to 05:30; offline drafts stay memory-only; the daily reminder stays optional Web Push with counts only.
