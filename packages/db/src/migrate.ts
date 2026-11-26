import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DbHandle } from "./client.js";

/**
 * Where the SQL files live. Resolved in this order: MIGRATIONS_DIR, next to this module (source layout,
 * tsx/vitest), then the repository layout relative to the working directory (bundled API started from
 * the repo root or from apps/api).
 */
export function resolveMigrationsDir(): string {
  const candidates = [
    process.env.MIGRATIONS_DIR,
    fileURLToPath(new URL("../migrations/", import.meta.url)),
    resolve(process.cwd(), "packages/db/migrations"),
    resolve(process.cwd(), "../../packages/db/migrations"),
  ].filter((c): c is string => Boolean(c));
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error(`No migrations directory found. Set MIGRATIONS_DIR. Tried: ${candidates.join(", ")}`);
  return found;
}

export const DEFAULT_MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

export interface MigrateOptions {
  dir?: string;
  log?: (message: string) => void;
}

/**
 * Apply all pending SQL migrations in lexical order. Each file runs in its own transaction together
 * with its bookkeeping row, so a failing migration leaves the database at the previous version.
 * Returns the names that were applied in this run (empty when already up to date).
 */
export async function migrate(handle: DbHandle, opts: MigrateOptions = {}): Promise<string[]> {
  const dir = opts.dir ?? resolveMigrationsDir();
  const log = opts.log ?? (() => undefined);
  const files = (await readdir(dir)).filter((f) => MIGRATION_FILE.test(f)).sort();

  await handle.raw.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const applied = new Set((await handle.raw.query<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));

  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await readFile(join(dir, file), "utf8");
    log(`applying ${file}`);
    await handle.raw.exec(`BEGIN;\n${body}\nINSERT INTO schema_migrations (name) VALUES ('${file}');\nCOMMIT;`);
    ran.push(file);
  }
  return ran;
}
