-- Foreign keys are checked with the table owner's privileges and therefore bypass row level security:
-- a row inserted in owner B's context could reference a parent row that belongs to owner A.
-- Composite foreign keys (owner_id, parent_id) → parent(owner_id, id) close that gap: a child can only
-- point at a parent of the same owner. test/rls-meta.test.ts requires this for every parent reference.

ALTER TABLE notes ADD CONSTRAINT notes_owner_id_id_key UNIQUE (owner_id, id);
ALTER TABLE note_conflicts
  ADD CONSTRAINT note_conflicts_owner_note_fkey FOREIGN KEY (owner_id, note_id) REFERENCES notes (owner_id, id) ON DELETE CASCADE;

ALTER TABLE habits ADD CONSTRAINT habits_owner_id_id_key UNIQUE (owner_id, id);
ALTER TABLE habit_rule_versions
  ADD CONSTRAINT habit_rule_versions_owner_habit_fkey FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE CASCADE;
ALTER TABLE checkins
  ADD CONSTRAINT checkins_owner_habit_fkey FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE CASCADE;

ALTER TABLE checkins ADD CONSTRAINT checkins_owner_id_id_key UNIQUE (owner_id, id);
ALTER TABLE checkin_revisions
  ADD CONSTRAINT checkin_revisions_owner_checkin_fkey FOREIGN KEY (owner_id, checkin_id) REFERENCES checkins (owner_id, id) ON DELETE CASCADE;
