import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/migrate.js";
import { createTestDb, type TestDb } from "../src/testing.js";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe("migrations", () => {
  it("applied every migration file exactly once", async () => {
    const rows = await db.raw.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name");
    expect(rows.map((r) => r.name)).toEqual([
      "0001_roles.sql",
      "0002_owners.sql",
      "0003_settings.sql",
      "0004_notes.sql",
      "0005_habits.sql",
      "0006_habit_rule_versions.sql",
      "0007_checkins.sql",
      "0008_owner_scoped_references.sql",
      "0009_habit_commitment_fields.sql",
      "0010_urge_logs.sql",
      "0011_reset_sessions.sql",
      "0012_settings_private_names.sql",
      "0013_projects_tasks.sql",
      "0014_plan_blocks_day_plans.sql",
      "0015_links.sql",
      "0016_reviews.sql",
      "0017_delete_owner.sql",
      "0018_habit_pauses.sql",
      "0019_settings_onboarding.sql",
      "0020_settings_day_start.sql",
      "0021_push_reminders.sql",
      "0022_day_plans_close.sql",
    ]);
  });

  it("is a no-op on the second run", async () => {
    const ran = await migrate(db);
    expect(ran).toEqual([]);
  });

  it("created the expected tables", async () => {
    const rows = await db.raw.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "checkin_revisions",
      "checkins",
      "day_plans",
      "habit_pauses",
      "habit_rule_versions",
      "habits",
      "note_conflicts",
      "notes",
      "owners",
      "plan_blocks",
      "projects",
      "push_subscriptions",
      "reminders",
      "reset_sessions",
      "reviews",
      "schema_migrations",
      "settings",
      "tasks",
      "urge_logs",
    ]);
  });

  it("created the application role without BYPASSRLS", async () => {
    const rows = await db.raw.query<{ rolbypassrls: boolean; rolcanlogin: boolean; rolsuper: boolean }>(
      "SELECT rolbypassrls, rolcanlogin, rolsuper FROM pg_roles WHERE rolname = 'thread_app'",
    );
    expect(rows).toEqual([{ rolbypassrls: false, rolcanlogin: false, rolsuper: false }]);
  });
});
