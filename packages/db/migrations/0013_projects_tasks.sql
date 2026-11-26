-- Planner: projects and tasks. Owner-scoped references use composite foreign keys; ON DELETE SET NULL
-- names the nullable column explicitly (PostgreSQL 15+), so owner_id is never nulled.
CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (owner_id, id)
);
CREATE INDEX projects_owner_idx ON projects (owner_id, archived_at, sort_order);
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
CREATE POLICY projects_owner ON projects USING (owner_id = app_owner_id()) WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON projects TO thread_app;

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  project_id uuid,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dropped')),
  due_date date,
  sort_order integer NOT NULL DEFAULT 0,
  -- a task can be the "linked task" of a habit and/or originate from a note
  habit_id uuid,
  note_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  deleted_at timestamptz,
  UNIQUE (owner_id, id),
  FOREIGN KEY (owner_id, project_id) REFERENCES projects (owner_id, id) ON DELETE SET NULL (project_id),
  FOREIGN KEY (owner_id, habit_id) REFERENCES habits (owner_id, id) ON DELETE SET NULL (habit_id),
  FOREIGN KEY (owner_id, note_id) REFERENCES notes (owner_id, id) ON DELETE SET NULL (note_id)
);
CREATE INDEX tasks_owner_status_idx ON tasks (owner_id, status, sort_order);
CREATE INDEX tasks_owner_project_idx ON tasks (owner_id, project_id);
CREATE INDEX tasks_owner_updated_idx ON tasks (owner_id, updated_at);
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tasks_owner ON tasks USING (owner_id = app_owner_id()) WITH CHECK (owner_id = app_owner_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON tasks TO thread_app;
