// Global search across notes, tasks, habits and projects. Private habits match only on their discreet
// label unless the owner reveals names; their rule text is never searched while masked.
import type { HabitKind } from "@thread/core";
import { schema, withOwnerTx, type Database } from "@thread/db";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { ensureSettings } from "../repos/settings.js";

export interface SearchResultDto {
  query: string;
  notes: Array<{ id: string; snippet: string; updatedAt: string; dayDate: string | null }>;
  tasks: Array<{ id: string; title: string; status: string; projectId: string | null }>;
  habits: Array<{ id: string; name: string; kind: HabitKind; masked: boolean; archived: boolean }>;
  projects: Array<{ id: string; name: string }>;
}

const LIMIT = 20;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

function snippet(body: string, q: string): string {
  const i = body.toLowerCase().indexOf(q.toLowerCase());
  const start = Math.max(0, i - 40);
  const text = body.slice(start, start + 160).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${text}${start + 160 < body.length ? "…" : ""}`;
}

export function searchRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const q = (c.req.query("q") ?? "").trim();
    if (q.length < 2) throw new ApiHttpError(400, "validation", "q must have at least 2 characters");
    if (q.length > 100) throw new ApiHttpError(400, "validation", "q is too long");
    const pattern = `%${escapeLike(q)}%`;
    const result = await withOwnerTx(db, ownerId, async (tx): Promise<SearchResultDto> => {
      const settings = await ensureSettings(tx, ownerId);
      const unmask = settings.showPrivateNames;
      const [notes, tasks, habits, projects] = await Promise.all([
        tx
          .select({ id: schema.notes.id, body: schema.notes.body, updatedAt: schema.notes.updatedAt, dayDate: schema.notes.dayDate })
          .from(schema.notes)
          .where(and(eq(schema.notes.ownerId, ownerId), isNull(schema.notes.deletedAt), ilike(schema.notes.body, pattern)))
          .orderBy(desc(schema.notes.updatedAt))
          .limit(LIMIT),
        tx
          .select({ id: schema.tasks.id, title: schema.tasks.title, status: schema.tasks.status, projectId: schema.tasks.projectId })
          .from(schema.tasks)
          .where(and(eq(schema.tasks.ownerId, ownerId), isNull(schema.tasks.deletedAt), ilike(schema.tasks.title, pattern)))
          .orderBy(desc(schema.tasks.updatedAt))
          .limit(LIMIT),
        tx
          .select({ id: schema.habits.id, name: schema.habits.name, kind: schema.habits.kind, isPrivate: schema.habits.isPrivate, displayLabel: schema.habits.displayLabel, archivedAt: schema.habits.archivedAt })
          .from(schema.habits)
          .where(
            and(
              eq(schema.habits.ownerId, ownerId),
              unmask
                ? or(ilike(schema.habits.name, pattern), ilike(schema.habits.displayLabel, pattern))
                : or(and(eq(schema.habits.isPrivate, false), ilike(schema.habits.name, pattern)), and(eq(schema.habits.isPrivate, true), ilike(schema.habits.displayLabel, pattern))),
            ),
          )
          .orderBy(sql`${schema.habits.archivedAt} is not null`, schema.habits.sortOrder)
          .limit(LIMIT),
        tx
          .select({ id: schema.projects.id, name: schema.projects.name })
          .from(schema.projects)
          .where(and(eq(schema.projects.ownerId, ownerId), isNull(schema.projects.archivedAt), ilike(schema.projects.name, pattern)))
          .limit(LIMIT),
      ]);
      return {
        query: q,
        notes: notes.map((n) => ({ id: n.id, snippet: snippet(n.body, q), updatedAt: n.updatedAt.toISOString(), dayDate: n.dayDate })),
        tasks,
        habits: habits.map((h) => ({ id: h.id, name: h.isPrivate && !unmask ? (h.displayLabel ?? "Private habit") : h.name, kind: h.kind, masked: h.isPrivate && !unmask, archived: h.archivedAt !== null })),
        projects,
      };
    });
    return c.json(result);
  });
  return r;
}
