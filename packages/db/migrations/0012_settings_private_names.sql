-- Private habits are masked in lists and on Today by default; the owner can reveal names explicitly.
ALTER TABLE settings ADD COLUMN show_private_names boolean NOT NULL DEFAULT false;
