# Thread

Private, single-user habit app with a notebook and planner. Set a rule → define what to do in the moment → check in honestly → adjust the plan.

Monorepo (npm workspaces):

| Path | What |
|---|---|
| `apps/web` | React 19 + Vite, Glass design, Clerk sign-in |
| `apps/api` | Hono on Node 22, bearer auth, owner gate, Postgres with row level security |
| `packages/core` | shared schemas and types (period/streak engine arrives in phase 2) |
| `packages/db` | Drizzle schema, SQL migrations, migrator, test database (PGlite) |
| `docs/` | phase plans, reviews, decisions, setup |

Quick start, deployment and the security model: [`docs/setup.md`](docs/setup.md). Plan and status: [`docs/00-phasenplan.md`](docs/00-phasenplan.md).

```bash
npm install
npm test
npm run dev:api   # http://localhost:8787 (embedded database, dev sign-in)
npm run dev:web   # http://localhost:5173
```
