-- Fix infinite recursion: lists <-> list_collaborators policies cross-reference.
-- Use SECURITY DEFINER functions with SET row_security = off so the other table
-- is read without RLS and the cycle is broken.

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

-- So list_collaborators policy can check list ownership without reading lists with RLS (no recursion)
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

-- Lists: use helpers that read list_collaborators without RLS
DROP POLICY IF EXISTS "Users can view own lists" ON public.lists;
DROP POLICY IF EXISTS "Collaborators can view shared lists" ON public.lists;
CREATE POLICY "Users can view own lists"
  ON public.lists FOR SELECT
  USING (
    auth.uid() = user_id
    OR auth.uid() = owner_id
    OR public.user_is_accepted_collaborator(id)
  );

DROP POLICY IF EXISTS "Editors can update shared lists" ON public.lists;
CREATE POLICY "Editors can update shared lists"
  ON public.lists FOR UPDATE
  USING (public.user_is_editor_of_list(id));

-- list_collaborators: check ownership via function so we don't read lists with RLS
DROP POLICY IF EXISTS "Owners can manage collaborators" ON public.list_collaborators;
CREATE POLICY "Owners can manage collaborators"
  ON public.list_collaborators FOR ALL
  USING (public.user_owns_list(list_id));
