-- One system: a note can become a habit, a habit can have a linked task, a note can belong to a habit
-- or to a planning day (daily journal).
ALTER TABLE habits ADD COLUMN source_note_id uuid;
ALTER TABLE habits ADD COLUMN linked_task_id uuid;
ALTER TABLE habits
  ADD CONSTRAINT habits_owner_source_note_fkey FOREIGN KEY (owner_id, source_note_id) REFERENCES notes (owner_id, id) ON DELETE SET NULL (source_note_id);
ALTER TABLE habits
  ADD CONSTRAINT habits_owner_linked_task_fkey FOREIGN KEY (owner_id, linked_task_id) REFERENCES tasks (owner_id, id) ON DELETE SET NULL (linked_task_id);

ALTER TABLE notes ADD COLUMN habit_id uuid;
ALTER TABLE notes ADD COLUMN day_date date;
ALTER TABLE notes
  ADD CONSTRAINT notes_owner_habit_fkey FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE SET NULL (habit_id);
-- At most one journal note per planning day.
CREATE UNIQUE INDEX notes_owner_day_date_key ON notes (owner_id, day_date) WHERE day_date IS NOT NULL AND deleted_at IS NULL;
