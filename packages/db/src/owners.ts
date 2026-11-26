import type { RawSql } from "./client.js";

export interface AddOwnerInput {
  clerkUserId: string;
  email?: string | null;
}

/** Provision (or refresh the email of) an owner. Requires an admin connection; the API role cannot write owners. */
export async function addOwner(raw: RawSql, input: AddOwnerInput): Promise<{ id: string; created: boolean }> {
  const rows = await raw.query<{ id: string; created: boolean }>(
    `INSERT INTO owners (clerk_user_id, email) VALUES ($1, $2)
     ON CONFLICT (clerk_user_id) DO UPDATE SET email = COALESCE(EXCLUDED.email, owners.email)
     RETURNING id, (xmax = 0) AS created`,
    [input.clerkUserId, input.email ?? null],
  );
  const row = rows[0];
  if (!row) throw new Error("addOwner: insert returned no row");
  return row;
}
