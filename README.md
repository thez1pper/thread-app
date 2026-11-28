# Thread

Private, single-user habit app with a notebook and planner. Set a rule → define what to do in the moment → check in honestly → adjust the plan.

## What it does

- **Habits** – Build / Reduce / Quit with a rule you can read in one sentence, minimum vs. full target, weekly goals with distinct days, prospective rule changes (history keeps the old rule), labelled corrections, late entries ("Log a past day"), pauses for illness or travel (paused days are not scheduled and stay labelled), a start date for new rules (today, tomorrow, next week), archive & restore, reorder, examples to start from. The habit page reads top-down: rule → check-in (with its state) → reset plan → "History & connections" (collapsed) → danger zone.
- **Honest streaks** – a day without a check-in stays *not logged*, never *done*; a recorded miss breaks the streak; Reduce earns credit only after you confirm the total; going over the limit is final. The planning day can start after midnight (Settings → "Day starts at"), so late nights belong to the day before.
- **Today** – three sections. *Your day*: main commitment pinned, the open blocks of the day on a timeline with a "now" line (done and skipped ones collapsed under "Earlier today"), tasks due today as "Anytime today", and on every linked block whether the habit itself is checked in. *Habits*: one-tap rows, done ones collapsed. *Still open*: open check-ins, blocks, due tasks, yesterday without a check-in, pauses ending, open review, the day note and from the evening a glance at tomorrow – nothing in it is ever filled in for you. Exactly one control on the page is primary: the block running now, otherwise the first open check-in. Two columns on desktop, one on the phone.
- **Private commitment preset** – porn-free / no masturbation / custom, each a separate rule with its own log; discreet label (display setting, not encryption); "Need a reset?" plan with reason, pre-chosen actions and a short timer; urge log separate from check-ins; after a lapse exactly one question.
- **Notebook** – autosave with server-side revision checks; stale saves become visible conflicts with both versions kept; "Turn this note into…" a habit, a task or a block, or attach it to a habit; journal note per day; filters and search.
- **Plan** – projects, tasks (due dates, done list per day folded away), time blocks linked to habits and tasks (editable, overlap hint), one Main Commitment per day. Rows show what they are for; edit, delete, rename and archive sit behind one "⋯" per row. A task that is the Main Commitment is marked as such and never listed twice on Today; completing or reopening the commitment does the same to the task.
- **Weekly review** – met / missed / not logged with named denominators, private habits hidden by default, planner summary, last week's change next to this week's numbers, obstacle → one change applied as a task, a block next week or a rule change.
- **Plan, continued** – "Copy day…" brings another day's blocks over as planned blocks (skipped ones and duplicates left out).
- **Daily reminder (optional)** – one Web Push notification a day at the time you choose, with counts only ("2 check-ins open · 1 block left"), never names or notes, and nothing at all when nothing is open. Needs VAPID keys on the server; without them the setting says so.
- **Onboarding** – a four-step introduction on first use: the loop and the four places, the first rule from an example or the wizard, the planning time zone (device zone suggested, never applied silently), and the honesty and privacy rules. Remembered on the server; available again from Settings.
- **Across everything** – search, keyboard shortcuts (`?`), skip link, sync states Saving / Synced / Not synced / Conflict, idempotent retries, offline banner with in-memory drafts and a sign-out guard, JSON backup & atomic import, Markdown export, account deletion, installable PWA shell (never caches API responses).

## Repository

Monorepo (npm workspaces):

| Path | What |
|---|---|
| `apps/web` | React 19 + Vite, Glass design, Clerk sign-in |
| `apps/api` | Hono on Node 22, bearer auth, owner allowlist, Postgres with forced row level security |
| `packages/core` | period/streak engine, review aggregation, shared zod schemas and DTO types |
| `packages/db` | Drizzle schema, SQL migrations, migrator, test database (PGlite) |
| `docs/` | phase plans, reviews, decisions, QA reports, setup |
| `scripts/e2e-smoke.mjs` | HTTP smoke of the whole loop against a running stack |
| `e2e/` | Playwright screenshot and layout gate (`docs/screenshots/`) |
| `scripts/perf-lighthouse.mjs` | Lighthouse Mobile measurement of Today (`docs/perf/`) |

Quick start, deployment and the security model: [`docs/setup.md`](docs/setup.md). Plan and status: [`docs/00-phasenplan.md`](docs/00-phasenplan.md). Latest round: the "finished app" assignment – plan [`docs/03-umsetzungsplan.md`](docs/03-umsetzungsplan.md), reports `docs/qa-report-phase-a…f.md`, final report [`docs/qa-report-final.md`](docs/qa-report-final.md), copy guide [`docs/04-copy.md`](docs/04-copy.md); all earlier rounds are listed in [`docs/00-phasenplan.md`](docs/00-phasenplan.md).

```bash
npm install
npm test                 # core, db, api, web (hermetic)
npm run lint && npm run typecheck
npm run dev:api          # http://localhost:8787 (embedded database, dev sign-in)
npm run dev:web          # http://localhost:5173
npm run smoke            # HTTP smoke of the whole loop against the running stack
npm run test:live        # renders every route against the running API (jsdom + axe)
npm run e2e              # Playwright: 11 widths × 5 states, fails on overflow, clipped buttons, small touch targets, low contrast
npm run e2e:quick        # same at 375 / 1024 / 1440 only
node scripts/perf-lighthouse.mjs   # Lighthouse Mobile against the production build (see docs/qa-report-phase-c.md)
```

First time in a fresh sandbox: `scripts/sandbox-setup.sh` installs dependencies, the browser and its system libraries.
