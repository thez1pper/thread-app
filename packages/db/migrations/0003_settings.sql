CREATE TABLE settings (
  owner_id uuid PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE,
  timezone text NOT NULL DEFAULT 'Europe/Berlin',
  week_start smallint NOT NULL DEFAULT 1 CHECK (week_start BETWEEN 0 AND 6),
  revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings FORCE ROW LEVEL SECURITY;
CREATE POLICY settings_owner ON settings
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON settings TO thread_app;
