-- Account deletion. The application role may not touch the owners table directly (D10); this
-- SECURITY DEFINER function removes exactly the calling owner's row. Every owner-scoped table
-- cascades from owners, so this is the one statement that deletes everything.
CREATE FUNCTION delete_my_owner() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF app_owner_id() IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM owners WHERE id = app_owner_id();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $$;
REVOKE ALL ON FUNCTION delete_my_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_my_owner() TO thread_app;
