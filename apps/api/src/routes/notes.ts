import { NoteCreateSchema, NoteUpdateSchema } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { etag, ifMatchRevision, parseJson, uuidParam } from "../lib/http.js";
import { toNoteDto } from "../lib/serialize.js";
import { createNote, deleteNote, getNote, listNotes, updateNote } from "../repos/notes.js";

export function notesRoutes(db: Database) {
  const r = new Hono<AppEnv>();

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

  return r;
}
