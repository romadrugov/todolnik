-- Allow users to SELECT list (id, name, etc.) for lists they have a pending invite to,
-- so the Invites UI can show the list name instead of "List f1bbbf...".

DROP POLICY IF EXISTS "Invited users can view list name (pending)" ON public.lists;
CREATE POLICY "Invited users can view list name (pending)"
  ON public.lists FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      WHERE list_collaborators.list_id = lists.id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'pending'
    )
  );
