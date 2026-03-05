-- Break lists <-> list_collaborators RLS recursion: use row_security = off inside
-- SECURITY DEFINER functions so the other table is read without triggering RLS.

-- VOLATILE required because we use SET LOCAL inside (STABLE would disallow SET)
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
      AND lc.role = 'edit'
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

-- list_collaborators: use helper so we don't read lists with RLS (stops recursion)
DROP POLICY IF EXISTS "Owners can manage collaborators" ON public.list_collaborators;
CREATE POLICY "Owners can manage collaborators"
  ON public.list_collaborators FOR ALL
  USING (public.user_owns_list(list_id));
