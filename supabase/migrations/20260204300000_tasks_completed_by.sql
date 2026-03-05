-- Store who completed a task per date (for shared lists: show completer avatar).
-- completed_by: JSONB object mapping date (YYYY-MM-DD) to user_id.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS completed_by JSONB DEFAULT '{}';

COMMENT ON COLUMN public.tasks.completed_by IS 'Maps completion date (YYYY-MM-DD) to user_id who completed the task.';
