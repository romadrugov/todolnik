-- CR-11: Restrict user_profiles SELECT to self and list peers (no global email enumeration).

CREATE OR REPLACE FUNCTION public.user_can_view_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
VOLATILE
AS $$
BEGIN
  IF p_profile_id = auth.uid() THEN
    RETURN true;
  END IF;

  SET LOCAL row_security = off;

  -- List owner can see collaborators on their lists.
  IF EXISTS (
    SELECT 1
    FROM public.lists l
    JOIN public.list_collaborators lc ON lc.list_id = l.id
    WHERE lc.user_id = p_profile_id
      AND (l.owner_id = auth.uid() OR l.user_id = auth.uid())
  ) THEN
    RETURN true;
  END IF;

  -- Shared-list peers, inviter, or invitee.
  RETURN EXISTS (
    SELECT 1
    FROM public.list_collaborators me
    JOIN public.list_collaborators them ON them.list_id = me.list_id
    WHERE me.user_id = auth.uid()
      AND them.user_id = p_profile_id
      AND (
        (me.status = 'accepted' AND them.status = 'accepted')
        OR me.invited_by = p_profile_id
        OR them.invited_by = auth.uid()
      )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.user_can_view_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_can_view_profile(uuid) TO authenticated;
DROP POLICY IF EXISTS "Profiles are readable" ON public.user_profiles;
CREATE POLICY "Profiles readable for self and list peers"
  ON public.user_profiles FOR SELECT
  USING (public.user_can_view_profile(id));
