-- Rules are versioned: a change creates a new version effective from a planning date; every period is
-- evaluated against the version in force when it started, so history is never rewritten.
CREATE TABLE habit_rule_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  effective_from date NOT NULL,
  rule jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (habit_id, version)
);
CREATE INDEX habit_rule_versions_owner_habit_idx ON habit_rule_versions (owner_id, habit_id, effective_from);

ALTER TABLE habit_rule_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE habit_rule_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY habit_rule_versions_owner ON habit_rule_versions
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON habit_rule_versions TO thread_app;
