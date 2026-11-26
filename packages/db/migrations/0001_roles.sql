-- Application role: holds table privileges and can never bypass row level security.
-- The API logs in as a LOGIN role that is a member of thread_app (see docs/setup.md).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'thread_app') THEN
    CREATE ROLE thread_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO thread_app;

-- Owner context for the current transaction (set via set_config('app.owner_id', <uuid>, true)).
-- current_setting(..., true) yields '' (not NULL) for an unset custom GUC, hence NULLIF.
CREATE OR REPLACE FUNCTION app_owner_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.owner_id', true), '')::uuid
$$;
REVOKE ALL ON FUNCTION app_owner_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_owner_id() TO thread_app;
