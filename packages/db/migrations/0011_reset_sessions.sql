-- "Need a reset?" sessions. Starting or ending one never changes a period or a streak; a lapse is
-- booked separately and deliberately as a regular check-in.
CREATE TABLE reset_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL,
  local_date date NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  chosen_action text CHECK (chosen_action IS NULL OR char_length(chosen_action) <= 120),
  ended_at timestamptz,
  outcome text CHECK (outcome IS NULL OR outcome IN ('urge_passed', 'lapse', 'dismissed')),
  CHECK ((ended_at IS NULL) = (outcome IS NULL)),
  FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE CASCADE
);
-- At most one active session per habit.
CREATE UNIQUE INDEX reset_sessions_one_active_per_habit ON reset_sessions (owner_id, habit_id) WHERE ended_at IS NULL;
CREATE INDEX reset_sessions_owner_started_idx ON reset_sessions (owner_id, started_at);

ALTER TABLE reset_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE reset_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY reset_sessions_owner ON reset_sessions
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON reset_sessions TO thread_app;
