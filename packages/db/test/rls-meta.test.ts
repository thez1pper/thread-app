// Structural guarantees for every table: this test must keep passing as later phases add tables.
import { getTableColumns, getTableName } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../src/schema.js";
import { createTestDb, type TestDb } from "../src/testing.js";

let db: TestDb;

interface TableRow {
  table_name: string;
  rls_enabled: boolean;
  rls_forced: boolean;
}
interface PolicyRow {
  tablename: string;
  policyname: string;
  cmd: string;
  qual: string | null;
  with_check: string | null;
}
interface GrantRow {
  table_name: string;
  grantee: string;
  privilege_type: string;
}

const BOOKKEEPING = new Set(["schema_migrations"]);

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

async function userTables(): Promise<TableRow[]> {
  return db.raw.query<TableRow>(`
    SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY c.relname`);
}

describe("row level security is enforced on every table", () => {
  it("every public table (except bookkeeping) has RLS enabled and forced", async () => {
    const tables = (await userTables()).filter((t) => !BOOKKEEPING.has(t.table_name));
    expect(tables.length).toBeGreaterThan(0);
    for (const t of tables) {
      expect(t.rls_enabled, `${t.table_name} must ENABLE ROW LEVEL SECURITY`).toBe(true);
      expect(t.rls_forced, `${t.table_name} must FORCE ROW LEVEL SECURITY`).toBe(true);
    }
  });

  it("every owner-scoped table has an owner policy with USING and WITH CHECK bound to app_owner_id()", async () => {
    const policies = await db.raw.query<PolicyRow>(
      "SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'public'",
    );
    for (const table of Object.values(schema.ownedTables)) {
      const name = getTableName(table);
      const forTable = policies.filter((p) => p.tablename === name && p.cmd === "ALL");
      expect(forTable.length, `${name} needs a policy FOR ALL`).toBeGreaterThan(0);
      for (const p of forTable) {
        expect(p.qual, `${name}.${p.policyname} USING`).toMatch(/owner_id = app_owner_id\(\)/);
        expect(p.with_check, `${name}.${p.policyname} WITH CHECK`).toMatch(/owner_id = app_owner_id\(\)/);
      }
    }
  });

  it("only the reminder registry may be readable without an owner context, and it holds no content", async () => {
    const policies = await db.raw.query<PolicyRow>("SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'public'");
    const open = policies.filter((p) => !/app_owner_id\(\)/.test(p.qual ?? ""));
    expect(open.map((p) => [p.tablename, p.cmd, p.qual])).toEqual([["reminders", "SELECT", "true"]]);
    const cols = await db.raw.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'reminders' ORDER BY column_name");
    expect(cols.map((c) => c.column_name)).toEqual(["last_sent_date", "minute", "owner_id", "updated_at"]);
  });

  it("owners is read-only for the application role and limited to the own row", async () => {
    const policies = await db.raw.query<PolicyRow>(
      "SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename = 'owners'",
    );
    expect(policies.map((p) => p.cmd)).toEqual(["SELECT"]);
    expect(policies[0]?.qual).toMatch(/id = app_owner_id\(\)/);
    const grants = await db.raw.query<GrantRow>(
      "SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'owners' AND grantee = 'thread_app'",
    );
    expect(grants.map((g) => g.privilege_type)).toEqual(["SELECT"]);
  });

  it("the application role has exactly the CRUD grants on owner-scoped tables and nothing is granted to PUBLIC", async () => {
    const grants = await db.raw.query<GrantRow>(
      "SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'public'",
    );
    expect(grants.filter((g) => g.grantee === "PUBLIC")).toEqual([]);
    for (const table of Object.values(schema.ownedTables)) {
      const name = getTableName(table);
      const privs = grants
        .filter((g) => g.table_name === name && g.grantee === "thread_app")
        .map((g) => g.privilege_type)
        .sort();
      expect(privs, `grants on ${name}`).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]);
    }
    expect(grants.filter((g) => g.table_name === "schema_migrations" && g.grantee === "thread_app")).toEqual([]);
  });

  it("app_owner_id() is NULL without context and nothing is visible", async () => {
    await db.asApp();
    try {
      const ctx = await db.raw.query<{ id: string | null }>("SELECT app_owner_id() AS id");
      expect(ctx[0]?.id).toBeNull();
      for (const table of Object.values(schema.ownedTables)) {
        const rows = await db.raw.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${getTableName(table)}`);
        expect(rows[0]?.n).toBe(0);
      }
    } finally {
      await db.asAdmin();
    }
  });
});

describe("parent references are owner-scoped", () => {
  it("every foreign key between owner-scoped tables is accompanied by a composite (owner_id, parent) key", async () => {
    interface FkRow {
      child: string;
      parent: string;
      columns: string[];
    }
    const fks = await db.raw.query<FkRow>(`
      SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent,
             array_agg(a.attname::text ORDER BY k.ord) AS columns
      FROM pg_constraint c
      JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE c.contype = 'f' AND n.nspname = 'public' AND c.confrelid::regclass::text <> 'owners'
      GROUP BY c.oid, c.conrelid, c.confrelid`);
    expect(fks.length).toBeGreaterThan(0);
    const pairs = new Map<string, FkRow[]>();
    for (const fk of fks) {
      const key = `${fk.child}→${fk.parent}`;
      pairs.set(key, [...(pairs.get(key) ?? []), fk]);
    }
    for (const [pair, list] of pairs) {
      expect(
        list.some((fk) => fk.columns.includes("owner_id")),
        `${pair} needs a composite foreign key that includes owner_id`,
      ).toBe(true);
    }
  });
});

describe("drizzle schema matches the migrated database", () => {
  it("has identical column sets per table", async () => {
    const tables = [schema.owners, ...Object.values(schema.ownedTables)];
    for (const table of tables) {
      const name = getTableName(table);
      const dbCols = await db.raw.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY column_name",
        [name],
      );
      const drizzleCols = Object.values(getTableColumns(table))
        .map((c) => c.name)
        .sort();
      expect(dbCols.map((c) => c.column_name), `columns of ${name}`).toEqual(drizzleCols);
    }
  });
});
