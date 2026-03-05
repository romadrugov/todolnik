-- List: how shared list tasks are considered complete (only for shared lists).
-- 'any' = one person checks -> task done; 'all' = every participant must check.
ALTER TABLE public.lists
  ADD COLUMN IF NOT EXISTS completion_mode TEXT DEFAULT 'any' CHECK (completion_mode IN ('any', 'all'));

COMMENT ON COLUMN public.lists.completion_mode IS 'For shared lists: any = one completer marks done, all = every participant must check.';

-- Task: who has "acknowledged" completion (for 'any' mode: other users tap checkbox after someone else completed).
-- acknowledged_by: JSONB mapping date (YYYY-MM-DD) to array of user_ids.
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS acknowledged_by JSONB DEFAULT '{}';

COMMENT ON COLUMN public.tasks.acknowledged_by IS 'Maps date (YYYY-MM-DD) to array of user_ids who acknowledged completion (any mode).';
