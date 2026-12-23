-- TEST ONLY. Live objects that no migration creates and that need tables from the first migration.

CREATE FUNCTION public.is_list_owner(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  select exists (
    select 1
    from public.lists
    where id = p_list_id
      and (owner_id = auth.uid() or user_id = auth.uid())
  );
$function$;

CREATE POLICY "Lists: owners can manage" ON public.lists FOR ALL
  USING (auth.uid() = owner_id OR auth.uid() = user_id)
  WITH CHECK (auth.uid() = owner_id OR auth.uid() = user_id);
CREATE POLICY "Lists: owners can view" ON public.lists FOR SELECT
  USING (auth.uid() = owner_id OR auth.uid() = user_id);
CREATE POLICY "Lists: collaborators can view shared lists" ON public.lists FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.list_collaborators
    WHERE list_collaborators.list_id = lists.id AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'));

CREATE POLICY "Tasks: owners can manage" ON public.tasks FOR ALL
  USING (EXISTS (SELECT 1 FROM public.lists WHERE lists.id = tasks.list_id AND (lists.owner_id = auth.uid() OR lists.user_id = auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.lists WHERE lists.id = tasks.list_id AND (lists.owner_id = auth.uid() OR lists.user_id = auth.uid())));
CREATE POLICY "Tasks: owners can view" ON public.tasks FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.lists WHERE lists.id = tasks.list_id AND (lists.owner_id = auth.uid() OR lists.user_id = auth.uid())));
CREATE POLICY "Tasks: collaborators can view" ON public.tasks FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.list_collaborators WHERE list_collaborators.list_id = tasks.list_id
    AND list_collaborators.user_id = auth.uid() AND list_collaborators.status = 'accepted'));
CREATE POLICY "Tasks: collaborators can insert" ON public.tasks FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.list_collaborators WHERE list_collaborators.list_id = tasks.list_id
    AND list_collaborators.user_id = auth.uid() AND list_collaborators.status = 'accepted'
    AND list_collaborators.role IN ('admin', 'edit')));
CREATE POLICY "Tasks: collaborators can update" ON public.tasks FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.list_collaborators WHERE list_collaborators.list_id = tasks.list_id
    AND list_collaborators.user_id = auth.uid() AND list_collaborators.status = 'accepted'
    AND list_collaborators.role IN ('admin', 'edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.list_collaborators WHERE list_collaborators.list_id = tasks.list_id
    AND list_collaborators.user_id = auth.uid() AND list_collaborators.status = 'accepted'
    AND list_collaborators.role IN ('admin', 'edit')));
DROP POLICY IF EXISTS "Editors can delete tasks" ON public.tasks;
CREATE POLICY "Editors can delete tasks" ON public.tasks FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.list_collaborators WHERE list_collaborators.list_id = tasks.list_id
    AND list_collaborators.user_id = auth.uid() AND list_collaborators.status = 'accepted'
    AND list_collaborators.role = 'edit'));
CREATE POLICY "Tasks: editors can delete" ON public.tasks FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.list_collaborators WHERE list_collaborators.list_id = tasks.list_id
    AND list_collaborators.user_id = auth.uid() AND list_collaborators.status = 'accepted'
    AND list_collaborators.role = 'edit'));
CREATE POLICY "Profiles insert self" ON public.user_profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Profiles update self" ON public.user_profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- update_habits_updated_at() and its trigger come from docs/sql/habits-table-setup.sql.
ALTER PUBLICATION supabase_realtime ADD TABLE public.lists, public.tasks, public.ui_state;
