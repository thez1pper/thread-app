-- Daily reminders over Web Push.
-- push_subscriptions: one row per device (endpoint + keys) – credentials, not content. Owner-scoped like everything else.
CREATE TABLE push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  endpoint text NOT NULL CHECK (char_length(endpoint) <= 2000),
  p256dh text NOT NULL,
  auth text NOT NULL,
  label text CHECK (label IS NULL OR char_length(label) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz,
  failures integer NOT NULL DEFAULT 0,
  UNIQUE (owner_id, endpoint)
);
CREATE INDEX push_subscriptions_owner_idx ON push_subscriptions (owner_id);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY push_subscriptions_owner ON push_subscriptions
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO thread_app;

-- reminders: the scheduler's work list – who wants a reminder at which minute of the day, and the last planning
-- day it was handled. It holds no content, which is why (and only why) it may be READ without an owner context:
-- the scheduler runs without one and then opens a normal owner transaction per owner for the actual work.
-- Writes stay owner-scoped.
CREATE TABLE reminders (
  owner_id uuid PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE,
  minute smallint NOT NULL CHECK (minute >= 0 AND minute < 1440),
  last_sent_date date,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders FORCE ROW LEVEL SECURITY;
CREATE POLICY reminders_owner ON reminders
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
CREATE POLICY reminders_registry_read ON reminders FOR SELECT USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON reminders TO thread_app;
