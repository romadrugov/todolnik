-- Fix: "SET is not allowed in a non-volatile function". Use VOLATILE so SET LOCAL is allowed.

CREATE OR REPLACE FUNCTION public.user_is_accepted_collaborator(p_list_id uuid)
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
  );
END;
$$;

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
      AND lc.role = 'admin'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.user_owns_list(p_list_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
VOLATILE
AS $$
BEGIN
  SET LOCAL row_security = off;
  RETURN EXISTS (
    SELECT 1 FROM public.lists l
    WHERE l.id = p_list_id
      AND (l.user_id = auth.uid() OR l.owner_id = auth.uid())
  );
END;
$$;
