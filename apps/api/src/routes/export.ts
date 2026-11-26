import type { ExportV1 } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { toNoteConflictDto, toNoteDto, toSettingsDto } from "../lib/serialize.js";
import { listConflicts, listNotes } from "../repos/notes.js";
import { ensureSettings } from "../repos/settings.js";

export function exportRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const data = await withOwnerTx(db, ownerId, async (tx) => {
      const [settings, notes, conflicts] = await Promise.all([
        ensureSettings(tx, ownerId),
        listNotes(tx, ownerId, { includeDeleted: true }),
        listConflicts(tx, ownerId),
      ]);
      return { settings, notes, conflicts };
    });
    const body: ExportV1 = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      settings: toSettingsDto(data.settings),
      notes: data.notes.map(toNoteDto),
      noteConflicts: data.conflicts.map(toNoteConflictDto),
    };
    c.header("Content-Disposition", `attachment; filename="thread-export-${body.exportedAt.slice(0, 10)}.json"`);
    return c.json(body);
  });
  return r;
}
