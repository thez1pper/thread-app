-- Personal context for the reset flow (phase 3). These are not part of the rule, so changing them
-- does not create a rule version.
ALTER TABLE habits ADD COLUMN reason text CHECK (reason IS NULL OR char_length(reason) <= 300);
ALTER TABLE habits ADD COLUMN alternatives jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(alternatives) = 'array' AND jsonb_array_length(alternatives) <= 3);
