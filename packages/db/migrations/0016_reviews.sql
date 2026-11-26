-- Weekly review: a recurring obstacle and exactly one concrete change for next week.
-- change_ref_id points at the task/block/habit the change was applied to (loose reference; the record
-- keeps its value even if that item is later deleted).
CREATE TABLE reviews (
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  obstacle text CHECK (obstacle IS NULL OR char_length(obstacle) <= 1000),
  change text CHECK (change IS NULL OR char_length(change) <= 500),
  change_kind text CHECK (change_kind IS NULL OR change_kind IN ('rule', 'block', 'task', 'note', 'none')),
  change_ref_id uuid,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, week_start)
);
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY reviews_owner ON reviews USING (owner_id = app_owner_id()) WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON reviews TO thread_app;
