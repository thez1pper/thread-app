// Backup import, Markdown export, account deletion.
import { ImportRequestSchema, documentCounts, type ImportSummary } from "@thread/core";
import { withOwnerTx, type Database, type RawSql } from "@thread/db";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, OwnerResolver } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson } from "../lib/http.js";
import { deleteAllHabits } from "../repos/habits.js";
import { deleteAllNotes, listNotes } from "../repos/notes.js";
import { deleteAllPlanner } from "../repos/planner.js";
import { deleteAllReviews } from "../repos/reviews.js";
import { deleteSettings } from "../repos/settings.js";
import { applyImport, validateImport } from "../services/import.js";

export interface IdentityDeleter {
  /** Removes the identity at the provider; resolves false when no provider is configured. */
  deleteIdentity(clerkUserId: string): Promise<boolean>;
}

export const noIdentityDeleter: IdentityDeleter = { deleteIdentity: async () => false };

export function importRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  /** Validate first; apply atomically. dryRun reports counts and problems without writing. */
  r.post("/", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, ImportRequestSchema);
    const summary = await withOwnerTx(db, ownerId, async (tx): Promise<ImportSummary> => {
      if (input.dryRun) {
        const problems = await validateImport(tx, ownerId, input.document, input.mode);
        return { mode: input.mode, dryRun: true, counts: documentCounts(input.document), problems };
      }
      return applyImport(tx, ownerId, input.document, input.mode);
    });
    return c.json(summary, summary.dryRun ? 200 : 201);
  });
  return r;
}

export function markdownExportRoute(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/notes.md", async (c) => {
    const ownerId = c.get("ownerId");
    const includeDeleted = c.req.query("includeDeleted") === "1";
    const notes = await withOwnerTx(db, ownerId, (tx) => listNotes(tx, ownerId, { includeDeleted }));
    const lines: string[] = [
      "# Thread – notes export",
      "",
      `> Exported ${new Date().toISOString()}. This file contains private text and may reference sensitive habits. Store it accordingly.`,
      "",
    ];
    for (const n of notes) {
      const first = n.body.split("\n").find((l) => l.trim())?.trim() ?? "";
      const title = n.dayDate ? `Journal ${n.dayDate}${first ? ` – ${first.slice(0, 80)}` : ""}` : first.slice(0, 80) || "Untitled";
      lines.push(`## ${title}`, "", `_id: ${n.id} · created ${n.createdAt.toISOString()} · updated ${n.updatedAt.toISOString()}${n.habitId ? ` · habit ${n.habitId}` : ""}${n.deletedAt ? " · deleted" : ""}_`, "", n.body, "");
    }
    c.header("Content-Type", "text/markdown; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="thread-notes-${new Date().toISOString().slice(0, 10)}.md"`);
    return c.body(lines.join("\n"));
  });
  return r;
}

const DeleteAccountSchema = z.object({ confirm: z.literal("DELETE") });

export function accountDeletionRoute(db: Database, raw: RawSql, resolver: OwnerResolver, identity: IdentityDeleter) {
  const r = new Hono<AppEnv>();
  /**
   * Deletes every record, the owner allowlist row (cascade) and – when a provider is configured – the identity.
   * The response states exactly what happened. Backups held by the hosting provider expire on their own schedule.
   */
  r.delete("/", async (c) => {
    const ownerId = c.get("ownerId");
    const clerkUserId = c.get("identity").clerkUserId;
    await parseJson(c, DeleteAccountSchema);
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const planner = await deleteAllPlanner(tx, ownerId);
      const reviews = await deleteAllReviews(tx, ownerId);
      const n = await deleteAllNotes(tx, ownerId);
      const habits = await deleteAllHabits(tx, ownerId);
      const settings = await deleteSettings(tx, ownerId);
      const rows = await tx.execute(`select delete_my_owner() as deleted`);
      const ownerDeleted = Boolean((rows as unknown as { rows?: Array<{ deleted: boolean }> }).rows?.[0]?.deleted ?? (rows as unknown as Array<{ deleted: boolean }>)[0]?.deleted);
      if (!ownerDeleted) throw new ApiHttpError(500, "internal", "Owner row could not be removed");
      return { deleted: { ...planner, ...n, habits, settings, reviews, owner: 1 } };
    });
    resolver.invalidate();
    let identityDeleted = false;
    let identityWarning: string | null = null;
    try {
      identityDeleted = await identity.deleteIdentity(clerkUserId);
      if (!identityDeleted) identityWarning = "No identity provider configured for deletion; remove the user in the provider dashboard.";
    } catch (e) {
      identityWarning = `Your data is gone, but the sign-in identity could not be removed automatically (${(e as Error).name}). Remove it in the provider dashboard.`;
    }
    void raw;
    return c.json({ ...result, identityDeleted, identityWarning });
  });
  return r;
}
