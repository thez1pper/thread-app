-- Allowlist of identities that may use this workspace. Rows are provisioned by the admin CLI only.
CREATE TABLE owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id text NOT NULL UNIQUE,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE owners FORCE ROW LEVEL SECURITY;

-- The application may only ever see its own owner row.
CREATE POLICY owners_self ON owners FOR SELECT USING (id = app_owner_id());
GRANT SELECT ON owners TO thread_app;

-- Login gate: resolve a verified identity to an owner id before any owner context exists.
-- SECURITY DEFINER so the lookup works under RLS; it returns a single id for an exact match only.
CREATE FUNCTION resolve_owner(p_clerk_user_id text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM owners WHERE clerk_user_id = p_clerk_user_id
$$;
REVOKE ALL ON FUNCTION resolve_owner(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_owner(text) TO thread_app;
