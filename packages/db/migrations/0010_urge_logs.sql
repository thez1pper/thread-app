-- Urges are logged separately from check-ins: an urge is not a lapse and never counts as a kept day.
-- The streak engine does not read this table.
CREATE TABLE urge_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL,
  client_entry_id uuid NOT NULL,
  local_date date NOT NULL,
  logged_at timestamptz NOT NULL DEFAULT now(),
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  via_reset boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  UNIQUE (owner_id, client_entry_id),
  FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE CASCADE
);
CREATE INDEX urge_logs_owner_habit_date_idx ON urge_logs (owner_id, habit_id, local_date);

ALTER TABLE urge_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE urge_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY urge_logs_owner ON urge_logs
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON urge_logs TO thread_app;
