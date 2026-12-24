CREATE TABLE tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL,
  title       text NOT NULL,
  due_date    date,
  status      text NOT NULL DEFAULT 'todo',
  priority    text NOT NULL DEFAULT 'medium',
  assignee_id uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tasks_status_check CHECK (status IN ('todo', 'in_progress', 'done')),
  CONSTRAINT tasks_priority_check CHECK (priority IN ('low', 'medium', 'high')),
  CONSTRAINT tasks_project_id_fkey FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES users (id) ON DELETE SET NULL
);

-- Match the listing order, with and without the status filter.
CREATE INDEX tasks_project_created_idx ON tasks (project_id, created_at DESC, id DESC);
CREATE INDEX tasks_project_status_created_idx ON tasks (project_id, status, created_at DESC, id DESC);
CREATE INDEX tasks_assignee_id_idx ON tasks (assignee_id);
