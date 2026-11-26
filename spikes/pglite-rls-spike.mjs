import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const q = (sql, params) => db.query(sql, params);
const log = (label, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? " — " + extra : ""}`);

// 1) Roles: can PGlite create a non-superuser role and switch to it?
await q(`CREATE ROLE thread_app NOLOGIN NOBYPASSRLS`);
await q(`CREATE TABLE owners (id uuid PRIMARY KEY, clerk_user_id text UNIQUE NOT NULL)`);
await q(`CREATE TABLE notes (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES owners(id),
  body text NOT NULL,
  revision int NOT NULL DEFAULT 1
)`);
await q(`ALTER TABLE notes ENABLE ROW LEVEL SECURITY`);
await q(`ALTER TABLE notes FORCE ROW LEVEL SECURITY`);
await q(`CREATE POLICY notes_owner ON notes
  USING (owner_id = NULLIF(current_setting('app.owner_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(current_setting('app.owner_id', true), '')::uuid)`);
await q(`GRANT SELECT, INSERT, UPDATE, DELETE ON notes TO thread_app`);
await q(`GRANT SELECT ON owners TO thread_app`);

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const noteA = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const noteB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
await q(`INSERT INTO owners VALUES ($1,'user_a'),($2,'user_b')`, [A, B]);
// seed as superuser with FORCE RLS: superuser bypasses RLS regardless → seed works
await q(`INSERT INTO notes VALUES ($1,$2,'A secret',1),($3,$4,'B secret',1)`, [noteA, A, noteB, B]);

// 2) Switch role (session-level) and verify RLS as the app role
await q(`SET ROLE thread_app`);
const who = await q(`SELECT current_user`);
log("SET ROLE thread_app works", who.rows[0].current_user === "thread_app", who.rows[0].current_user);

// No owner context → nothing visible
const none = await q(`SELECT count(*)::int AS n FROM notes`);
log("no app.owner_id → 0 rows visible", none.rows[0].n === 0, `n=${none.rows[0].n}`);

// Owner A context inside a transaction with SET LOCAL
await q(`BEGIN`);
await q(`SELECT set_config('app.owner_id', $1, true)`, [A]);
const seeA = await q(`SELECT id, body FROM notes ORDER BY body`);
log("owner A sees only own note", seeA.rows.length === 1 && seeA.rows[0].id === noteA, JSON.stringify(seeA.rows.map(r => r.body)));

// Known-ID attack: A tries to read/update/delete B's note by id
const readB = await q(`SELECT id FROM notes WHERE id = $1`, [noteB]);
log("owner A cannot read B's note by known id", readB.rows.length === 0);
const updB = await q(`UPDATE notes SET body = 'pwned' WHERE id = $1`, [noteB]);
log("owner A cannot update B's note by known id", updB.affectedRows === 0, `affected=${updB.affectedRows}`);
const delB = await q(`DELETE FROM notes WHERE id = $1`, [noteB]);
log("owner A cannot delete B's note by known id", delB.affectedRows === 0, `affected=${delB.affectedRows}`);

// Client-supplied owner_id spoof: A inserts a row claiming owner B → WITH CHECK must reject
let spoofRejected = false;
try {
  await q(`SAVEPOINT s1`);
  await q(`INSERT INTO notes VALUES ($1,$2,'spoof',1)`, ["cccccccc-cccc-cccc-cccc-cccccccccccc", B]);
  await q(`RELEASE SAVEPOINT s1`);
} catch (e) {
  spoofRejected = /row-level security/i.test(e.message);
  await q(`ROLLBACK TO SAVEPOINT s1`);
}
log("insert with foreign owner_id rejected by WITH CHECK", spoofRejected);
await q(`COMMIT`);

// After COMMIT, SET LOCAL must be gone
const after = await q(`SELECT count(*)::int AS n FROM notes`);
log("owner context cleared after COMMIT (SET LOCAL semantics)", after.rows[0].n === 0, `n=${after.rows[0].n}`);

// Owner B sees only own note
await q(`BEGIN`);
await q(`SELECT set_config('app.owner_id', $1, true)`, [B]);
const seeB = await q(`SELECT body FROM notes`);
log("owner B sees only own note", seeB.rows.length === 1 && seeB.rows[0].body === "B secret");
await q(`COMMIT`);

// 3) Optimistic concurrency primitive: UPDATE ... WHERE revision = $base
await q(`BEGIN`);
await q(`SELECT set_config('app.owner_id', $1, true)`, [A]);
const ok1 = await q(`UPDATE notes SET body='v2', revision=revision+1 WHERE id=$1 AND revision=$2`, [noteA, 1]);
const stale = await q(`UPDATE notes SET body='stale', revision=revision+1 WHERE id=$1 AND revision=$2`, [noteA, 1]);
log("revision check: first save applies, stale save affects 0 rows", ok1.affectedRows === 1 && stale.affectedRows === 0);
await q(`COMMIT`);

// 4) Idempotency primitive: unique (owner_id, client_entry_id) + ON CONFLICT DO NOTHING
await q(`RESET ROLE`);
await q(`CREATE TABLE checkins (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, client_entry_id uuid NOT NULL, value int, UNIQUE (owner_id, client_entry_id))`);
await q(`ALTER TABLE checkins ENABLE ROW LEVEL SECURITY`);
await q(`ALTER TABLE checkins FORCE ROW LEVEL SECURITY`);
await q(`CREATE POLICY c_owner ON checkins USING (owner_id = NULLIF(current_setting('app.owner_id', true), '')::uuid) WITH CHECK (owner_id = NULLIF(current_setting('app.owner_id', true), '')::uuid)`);
await q(`GRANT SELECT, INSERT, UPDATE, DELETE ON checkins TO thread_app`);
await q(`SET ROLE thread_app`);
await q(`BEGIN`);
await q(`SELECT set_config('app.owner_id', $1, true)`, [A]);
const cid = "dddddddd-dddd-dddd-dddd-dddddddddddd";
await q(`INSERT INTO checkins (owner_id, client_entry_id, value) VALUES ($1,$2,12) ON CONFLICT (owner_id, client_entry_id) DO NOTHING`, [A, cid]);
await q(`INSERT INTO checkins (owner_id, client_entry_id, value) VALUES ($1,$2,12) ON CONFLICT (owner_id, client_entry_id) DO NOTHING`, [A, cid]);
const cnt = await q(`SELECT count(*)::int AS n FROM checkins`);
log("retry of same client_entry_id creates no duplicate", cnt.rows[0].n === 1, `n=${cnt.rows[0].n}`);
await q(`COMMIT`);

// 5) Timezone support inside PGlite (needed for period boundary tests in SQL, if any)
await q(`RESET ROLE`);
try {
  const tz = await q(`SELECT (timestamptz '2026-03-29 00:30:00+00' AT TIME ZONE 'Europe/Berlin')::text AS local`);
  log("timezone database available (Europe/Berlin)", true, tz.rows[0].local);
} catch (e) {
  log("timezone database available (Europe/Berlin)", false, e.message);
}
const v = await q(`SELECT version()`);
console.log("postgres:", v.rows[0].version.split(" on ")[0]);
await db.close();
