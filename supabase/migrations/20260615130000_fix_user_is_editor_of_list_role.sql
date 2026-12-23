-- CR-13: Restore user_is_editor_of_list to check role 'edit' (045/046 intent).
-- 20260204700000_fix_volatile_functions.sql accidentally used 'admin'.

CREATE OR REPLACE FUNCTION public.user_is_editor_of_list(p_list_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
VOLATILE
AS $$
BEGIN
  SET LOCAL row_security = off;
  RETURN EXISTS (
    SELECT 1 FROM public.list_collaborators lc
    WHERE lc.list_id = p_list_id
      AND lc.user_id = auth.uid()
      AND lc.status = 'accepted'
      AND lc.role = 'edit'
  );
END;
$$;
