CREATE TABLE habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('build', 'reduce', 'quit')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  -- Private habits show only display_label outside their own detail page (phase 3).
  is_private boolean NOT NULL DEFAULT false,
  display_label text CHECK (display_label IS NULL OR char_length(display_label) BETWEEN 1 AND 40),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX habits_owner_idx ON habits (owner_id, archived_at, sort_order);

ALTER TABLE habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE habits FORCE ROW LEVEL SECURITY;
CREATE POLICY habits_owner ON habits
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON habits TO thread_app;
