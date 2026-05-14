-- P0.2: RLS on error_logs — only controlled INSERT from the app; no client reads/updates/deletes.
-- Client (logger.ts): insert with optional user_id from getUser(); anon sessions omit user_id.
-- See docs/supabase_plan.md.

-- Narrow table privileges: app only INSERTs from PostgREST (anon + authenticated).
REVOKE ALL ON public.error_logs FROM anon, authenticated;
GRANT INSERT ON public.error_logs TO anon, authenticated;

ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "error_logs_insert_client" ON public.error_logs;
CREATE POLICY "error_logs_insert_client"
  ON public.error_logs
  FOR INSERT
  WITH CHECK (
    -- Anonymous session: cannot set user_id (prevents impersonation).
    (auth.uid() IS NULL AND user_id IS NULL)
    OR
    -- Logged in: optional user_id must match JWT or be omitted.
    (auth.uid() IS NOT NULL AND (user_id IS NULL OR user_id = auth.uid()))
  );

COMMENT ON POLICY "error_logs_insert_client" ON public.error_logs IS
  'Allow error/warn reports from browser: anon only without user_id; authenticated with user_id = auth.uid() or null.';
