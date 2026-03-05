-- Allow users to delete their own row from list_collaborators (leave shared list).
-- Without this policy, collaborators cannot leave a list (DELETE is denied by RLS)
-- and the owner will still see them in the Collaborators dialog.

DROP POLICY IF EXISTS "Users can delete own collaborator row" ON public.list_collaborators;
CREATE POLICY "Users can delete own collaborator row"
  ON public.list_collaborators FOR DELETE
  USING (auth.uid() = user_id);
