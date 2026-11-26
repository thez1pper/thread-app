-- Time blocks live in planning minutes of a planning day (no timestamps), so time-zone changes and
-- DST never move a plan. One day plan per date carries the single Main Commitment.
CREATE TABLE plan_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  duration_min smallint NOT NULL CHECK (duration_min BETWEEN 5 AND 720),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  task_id uuid,
  habit_id uuid,
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'started', 'done', 'skipped')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (owner_id, id),
  FOREIGN KEY (owner_id, task_id) REFERENCES tasks (owner_id, id) ON DELETE SET NULL (task_id),
  FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE SET NULL (habit_id)
);
CREATE INDEX plan_blocks_owner_date_idx ON plan_blocks (owner_id, local_date, start_minute);
CREATE INDEX plan_blocks_owner_updated_idx ON plan_blocks (owner_id, updated_at);
ALTER TABLE plan_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_blocks FORCE ROW LEVEL SECURITY;
CREATE POLICY plan_blocks_owner ON plan_blocks USING (owner_id = app_owner_id()) WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON plan_blocks TO thread_app;

CREATE TABLE day_plans (
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  main_task_id uuid,
  main_text text CHECK (main_text IS NULL OR char_length(main_text) BETWEEN 1 AND 200),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, local_date),
  CHECK (NOT (main_task_id IS NOT NULL AND main_text IS NOT NULL)),
  FOREIGN KEY (owner_id, main_task_id) REFERENCES tasks (owner_id, id) ON DELETE SET NULL (main_task_id)
);
ALTER TABLE day_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE day_plans FORCE ROW LEVEL SECURITY;
CREATE POLICY day_plans_owner ON day_plans USING (owner_id = app_owner_id()) WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON day_plans TO thread_app;
