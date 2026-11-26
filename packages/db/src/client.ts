import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import pg from "pg";
import * as schema from "./schema.js";

export type Schema = typeof schema;
export type Database = NodePgDatabase<Schema> | PgliteDatabase<Schema>;
export type Tx = PgTransaction<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>;

/** Minimal raw access used by the migrator and the admin CLI (multi-statement exec, parameterised query). */
export interface RawSql {
  exec(sqlText: string): Promise<void>;
  query<T = Record<string, unknown>>(sqlText: string, params?: unknown[]): Promise<T[]>;
}

export interface DbHandle {
  driver: "pg" | "pglite";
  db: Database;
  raw: RawSql;
  close(): Promise<void>;
}

/** Postgres OID of the DATE type. Planning dates must stay "YYYY-MM-DD" strings – never driver-local Date objects. */
const DATE_OID = 1082;
pg.types.setTypeParser(DATE_OID, (value: string) => value);

export async function openPg(connectionString: string, opts: { max?: number } = {}): Promise<DbHandle> {
  const pool = new pg.Pool({ connectionString, max: opts.max ?? 5 });
  const db = drizzlePg(pool, { schema });
  const raw: RawSql = {
    async exec(sqlText) {
      const client = await pool.connect();
      try {
        await client.query(sqlText);
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async query(sqlText, params) {
      const res = await pool.query(sqlText, params as unknown[] | undefined);
      return res.rows;
    },
  };
  return { driver: "pg", db, raw, close: () => pool.end() };
}

/**
 * Directories a Postgres cluster expects to exist even when empty. Snapshot/restore tooling tends to drop
 * empty directories, after which the cluster refuses to start ("could not open directory pg_notify").
 */
const PG_EMPTY_DIRS = [
  "pg_notify",
  "pg_stat",
  "pg_stat_tmp",
  "pg_tblspc",
  "pg_twophase",
  "pg_snapshots",
  "pg_commit_ts",
  "pg_dynshmem",
  "pg_replslot",
  "pg_serial",
  "pg_logical/snapshots",
  "pg_logical/mappings",
  "pg_wal/archive_status",
  "pg_wal/summaries",
];

async function repairClusterLayout(dataDir: string): Promise<void> {
  if (!existsSync(join(dataDir, "PG_VERSION"))) return;
  await Promise.all(PG_EMPTY_DIRS.map((d) => mkdir(join(dataDir, d), { recursive: true })));
}

/** In-memory when dataDir is omitted; persistent on disk otherwise (used for local development). */
export async function openPglite(dataDir?: string): Promise<DbHandle> {
  if (dataDir) {
    // PGlite creates only the last path segment itself.
    await mkdir(dataDir, { recursive: true });
    await repairClusterLayout(dataDir);
  }
  const parsers = { [DATE_OID]: (value: string) => value };
  const client = dataDir ? new PGlite(dataDir, { parsers }) : new PGlite({ parsers });
  await client.waitReady;
  const db = drizzlePglite(client, { schema });
  const raw: RawSql = {
    async exec(sqlText) {
      try {
        await client.exec(sqlText);
      } catch (err) {
        await client.exec("ROLLBACK").catch(() => undefined);
        throw err;
      }
    },
    async query(sqlText, params) {
      const res = await client.query(sqlText, params as unknown[] | undefined);
      return res.rows as never[];
    },
  };
  return { driver: "pglite", db, raw, close: () => client.close() };
}

/**
 * Run `fn` inside a transaction whose owner context is fixed to `ownerId`.
 * Row level security policies read the context via app_owner_id(); set_config(..., true) is
 * transaction-local, so the context disappears at COMMIT/ROLLBACK.
 */
export async function withOwnerTx<T>(db: Database, ownerId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  // Both drivers expose the same transaction API; the generic parameters differ only in the result HKT.
  return (db as NodePgDatabase<Schema>).transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.owner_id', ${ownerId}, true)`);
    return fn(tx as unknown as Tx);
  });
}

/** Resolve a verified identity to an owner id (login gate). Works without an owner context. */
export async function resolveOwnerId(raw: RawSql, clerkUserId: string): Promise<string | null> {
  const rows = await raw.query<{ id: string | null }>("SELECT resolve_owner($1) AS id", [clerkUserId]);
  return rows[0]?.id ?? null;
}
