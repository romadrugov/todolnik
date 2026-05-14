-- P0.3: RLS on ui_state — each user only their row (PK user_id).
-- Client: loadUserData .eq('user_id', userId); useUiState upsert with userRef.current.id.
-- See docs/supabase_plan.md.

REVOKE ALL ON public.ui_state FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ui_state TO authenticated;

ALTER TABLE public.ui_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ui_state_select_own" ON public.ui_state;
DROP POLICY IF EXISTS "ui_state_insert_own" ON public.ui_state;
DROP POLICY IF EXISTS "ui_state_update_own" ON public.ui_state;

CREATE POLICY "ui_state_select_own"
  ON public.ui_state
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "ui_state_insert_own"
  ON public.ui_state
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "ui_state_update_own"
  ON public.ui_state
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMENT ON POLICY "ui_state_select_own" ON public.ui_state IS 'User reads only their ui_state row.';
COMMENT ON POLICY "ui_state_insert_own" ON public.ui_state IS 'First-time upsert insert; user_id must match JWT.';
COMMENT ON POLICY "ui_state_update_own" ON public.ui_state IS 'Upsert updates; cannot reassign row to another user.';
