-- Rituals (implementation plan, Phase B): a day can be closed explicitly, and the morning pass may flag the one
-- rule that will be hard today. Both are statements by the owner – nothing is logged or resolved by them.
ALTER TABLE day_plans ADD COLUMN closed_at timestamptz;
ALTER TABLE day_plans ADD COLUMN hard_habit_id uuid;
ALTER TABLE day_plans
  ADD CONSTRAINT day_plans_hard_habit_fk FOREIGN KEY (owner_id, hard_habit_id) REFERENCES habits (owner_id, id) ON DELETE SET NULL (hard_habit_id);
