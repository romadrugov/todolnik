-- Task-level completion mode (moved from list setting).
-- 'any' = one person checks -> task done; 'all' = every participant must check. Default 'any'.
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS completion_mode TEXT DEFAULT 'any' CHECK (completion_mode IN ('any', 'all'));

COMMENT ON COLUMN public.tasks.completion_mode IS 'Per task: any = one completer marks done, all = every participant must check.';
