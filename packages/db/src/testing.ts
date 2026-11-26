// Test helpers: an in-memory PGlite database with all migrations applied.
// Tests can switch between the restricted application role and the superuser to prove that
// row level security and application-level filtering each hold on their own.
//
// PGlite has a single connection: never call `raw.*` while a withOwnerTx() transaction is open on the
// same handle (it waits for the transaction lock and deadlocks). Use `tx.*` inside the transaction.
import { openPglite, type DbHandle } from "./client.js";
import { migrate } from "./migrate.js";
import { addOwner } from "./owners.js";

export interface TestDb extends DbHandle {
  /** Run subsequent statements as the restricted application role (RLS enforced). */
  asApp(): Promise<void>;
  /** Run subsequent statements as the superuser (RLS bypassed). */
  asAdmin(): Promise<void>;
  /** Provision an owner regardless of the current role, then restore the role. */
  createOwner(clerkUserId: string, email?: string): Promise<string>;
}

export async function createTestDb(): Promise<TestDb> {
  const handle = await openPglite();
  await migrate(handle);
  let current: "app" | "admin" = "admin";
  const asApp = async () => {
    await handle.raw.exec("SET ROLE thread_app");
    current = "app";
  };
  const asAdmin = async () => {
    await handle.raw.exec("RESET ROLE");
    current = "admin";
  };
  return {
    ...handle,
    asApp,
    asAdmin,
    async createOwner(clerkUserId, email) {
      const before = current;
      await asAdmin();
      const { id } = await addOwner(handle.raw, { clerkUserId, email: email ?? null });
      if (before === "app") await asApp();
      return id;
    },
  };
}
