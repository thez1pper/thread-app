-- Pauses (illness, travel). A paused day is not a scheduled period: neither met nor "not logged",
-- it never extends or breaks a streak. Pauses stay visible on the habit page and in the export, so a
-- repaired record is always a labelled one.
CREATE TABLE habit_pauses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL,
  from_date date NOT NULL,
  to_date date NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (to_date >= from_date),
  FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE CASCADE
);
CREATE INDEX habit_pauses_owner_habit_idx ON habit_pauses (owner_id, habit_id, from_date);

ALTER TABLE habit_pauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE habit_pauses FORCE ROW LEVEL SECURITY;
CREATE POLICY habit_pauses_owner ON habit_pauses
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON habit_pauses TO thread_app;
