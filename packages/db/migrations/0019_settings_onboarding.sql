-- The introduction is shown once per owner, on whichever device they use first; the flag lives with the settings.
ALTER TABLE settings ADD COLUMN onboarding_done_at timestamptz;
