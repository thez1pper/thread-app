import { LocalDateSchema, NoteConflictResolveSchema, NoteCreateSchema, NoteMetaUpdateSchema, NoteUpdateSchema, planningDateOf } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { etag, ifMatchRevision, parseJson, uuidParam } from "../lib/http.js";
import { toNoteConflictDto, toNoteDto } from "../lib/serialize.js";
import { createNote, deleteNote, ensureDayNote, getNote, listNoteConflicts, listNotes, resolveNoteConflict, restoreNote, updateNote, updateNoteMeta } from "../repos/notes.js";
import { ensureSettings } from "../repos/settings.js";
import { assertHabit } from "../services/planner.js";

export function notesRoutes(db: Database, now: () => Date = () => new Date()) {
  const r = new Hono<AppEnv>();

  /** Journal note of a planning day (default today); created empty on first access. */
  r.get("/day/:date", async (c) => {
    const ownerId = c.get("ownerId");
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      const raw = c.req.param("date");
      const date = raw === "today" ? today : LocalDateSchema.safeParse(raw).success ? raw : null;
      if (!date) throw new ApiHttpError(400, "validation", "date must be YYYY-MM-DD or 'today'");
      if (date > today) throw new ApiHttpError(400, "validation", "Journal notes exist for today and the past");
      return ensureDayNote(tx, ownerId, date);
    });
    c.header("ETag", etag(result.row.revision));
    return c.json(toNoteDto(result.row), result.created ? 201 : 200);
  });

  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const sinceRaw = c.req.query("since");
    const since = sinceRaw ? new Date(sinceRaw) : undefined;
    if (since && Number.isNaN(since.getTime())) throw new ApiHttpError(400, "validation", "since must be an ISO timestamp");
    const includeDeleted = c.req.query("includeDeleted") === "1";
    const rows = await withOwnerTx(db, ownerId, (tx) => listNotes(tx, ownerId, { since, includeDeleted }));
    return c.json({ notes: rows.map(toNoteDto) });
  });

  r.post("/", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, NoteCreateSchema);
    const result = await withOwnerTx(db, ownerId, (tx) => createNote(tx, ownerId, input));
    if (result.kind === "id_unavailable") throw new ApiHttpError(409, "conflict", "This id cannot be used");
    c.header("ETag", etag(result.row.revision));
    return c.json(toNoteDto(result.row), result.kind === "created" ? 201 : 200);
  });

  r.get("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, (tx) => getNote(tx, ownerId, id));
    if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    c.header("ETag", etag(row.revision));
    return c.json(toNoteDto(row));
  });

  r.put("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const ifMatch = ifMatchRevision(c, { required: true })!;
    const input = await parseJson(c, NoteUpdateSchema);
    const result = await withOwnerTx(db, ownerId, (tx) => updateNote(tx, ownerId, id, input.body, ifMatch));
    if (result.kind === "not_found") throw new ApiHttpError(404, "not_found", "Not found");
    if (result.kind === "stale") {
      throw new ApiHttpError(409, "conflict", "The note changed since you loaded it; your text was kept as a conflict", {
        current: toNoteDto(result.current),
      });
    }
    c.header("ETag", etag(result.row.revision));
    return c.json(toNoteDto(result.row));
  });

  r.delete("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, (tx) => deleteNote(tx, ownerId, id));
    if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    return c.json(toNoteDto(row));
  });

  /** Undo of a delete: the note comes back with a new revision. 404 when there is nothing deleted to restore. */
  r.post("/:id/restore", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, (tx) => restoreNote(tx, ownerId, id));
    if (!row) throw new ApiHttpError(404, "not_found", "Nothing to restore");
    c.header("ETag", etag(row.revision));
    return c.json(toNoteDto(row));
  });

  /** Links of a note: belongs to a habit, journal day. */
  r.put("/:id/meta", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, NoteMetaUpdateSchema);
    const row = await withOwnerTx(db, ownerId, async (tx) => {
      await assertHabit(tx, ownerId, patch.habitId);
      const updated = await updateNoteMeta(tx, ownerId, id, patch);
      if (!updated) throw new ApiHttpError(404, "not_found", "Not found");
      return updated;
    });
    return c.json(toNoteDto(row));
  });

  /** Stored versions from stale saves – nothing is ever discarded silently. */
  r.get("/:id/conflicts", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const includeResolved = c.req.query("includeResolved") === "1";
    const rows = await withOwnerTx(db, ownerId, async (tx) => {
      const note = await getNote(tx, ownerId, id, { includeDeleted: true });
      if (!note) throw new ApiHttpError(404, "not_found", "Not found");
      return listNoteConflicts(tx, ownerId, id, { includeResolved });
    });
    return c.json({ conflicts: rows.map(toNoteConflictDto) });
  });

  r.post("/:id/conflicts/:cid/resolve", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const cid = uuidParam(c, "cid");
    const input = await parseJson(c, NoteConflictResolveSchema);
    const result = await withOwnerTx(db, ownerId, (tx) => resolveNoteConflict(tx, ownerId, id, cid, input.action));
    if (result.kind === "not_found") throw new ApiHttpError(404, "not_found", "Not found");
    c.header("ETag", etag(result.note.revision));
    return c.json({ action: input.action, note: toNoteDto(result.note), supersededConflictId: result.kind === "restored" ? result.supersededConflictId : null });
  });

  return r;
}
