// Repository functions filter by owner explicitly even though RLS already scopes every query:
// two independent barriers, each tested on its own.
import type { SettingsUpdate } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, eq, sql } from "drizzle-orm";

const { settings } = schema;
export type SettingsRow = typeof settings.$inferSelect;

export async function ensureSettings(tx: Tx, ownerId: string): Promise<SettingsRow> {
  await tx.insert(settings).values({ ownerId }).onConflictDoNothing();
  const [row] = await tx.select().from(settings).where(eq(settings.ownerId, ownerId));
  if (!row) throw new Error("settings row missing after ensure");
  return row;
}

export type UpdateResult = { kind: "ok"; row: SettingsRow } | { kind: "stale"; current: SettingsRow };

/** `at` is the application clock (D23) for the onboarding timestamp. */
export async function updateSettings(tx: Tx, ownerId: string, patch: SettingsUpdate, ifMatch: number | undefined, at: Date): Promise<UpdateResult> {
  await ensureSettings(tx, ownerId);
  const where = ifMatch === undefined ? eq(settings.ownerId, ownerId) : and(eq(settings.ownerId, ownerId), eq(settings.revision, ifMatch));
  const [row] = await tx
    .update(settings)
    .set({
      ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
      ...(patch.weekStart !== undefined ? { weekStart: patch.weekStart } : {}),
      ...(patch.showPrivateNames !== undefined ? { showPrivateNames: patch.showPrivateNames } : {}),
      ...(patch.onboardingDone !== undefined ? { onboardingDoneAt: patch.onboardingDone ? at : null } : {}),
      ...(patch.dayStartMinute !== undefined ? { dayStartMinute: patch.dayStartMinute } : {}),
      revision: sql`${settings.revision} + 1`,
      updatedAt: sql`now()`,
    })
    .where(where)
    .returning();
  if (row) return { kind: "ok", row };
  const current = await ensureSettings(tx, ownerId);
  return { kind: "stale", current };
}

export async function deleteSettings(tx: Tx, ownerId: string): Promise<number> {
  const rows = await tx.delete(settings).where(eq(settings.ownerId, ownerId)).returning({ ownerId: settings.ownerId });
  return rows.length;
}
