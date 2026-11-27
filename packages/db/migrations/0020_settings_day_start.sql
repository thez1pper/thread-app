-- The planning day may start after midnight (e.g. 04:00): late nights then belong to the day before.
-- Applies to habit periods, check-ins and the Today page; calendar dates in Plan stay calendar dates.
ALTER TABLE settings ADD COLUMN day_start_minute smallint NOT NULL DEFAULT 0 CHECK (day_start_minute >= 0 AND day_start_minute < 360);
