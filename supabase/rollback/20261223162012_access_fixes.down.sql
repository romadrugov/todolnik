-- Undoes 20261223162012_access_fixes.sql and returns the exact earlier rules. No user data is touched.

DROP TRIGGER IF EXISTS list_collaborators_guard ON public.list_collaborators;
DROP FUNCTION IF EXISTS public.list_collaborators_guard();
DROP TRIGGER IF EXISTS lists_keep_owner ON public.lists;
DROP FUNCTION IF EXISTS public.lists_keep_owner();

DROP POLICY IF EXISTS "Allow users to manage their own tasks" ON public.tasks;
CREATE POLICY "Allow users to manage their own tasks" ON public.tasks
  FOR ALL TO authenticated USING (auth.uid() = user_id);

GRANT EXECUTE ON FUNCTION public.grant_premium_play_lifetime(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS "Authenticated users can upload 5b60n4_0" ON storage.objects;
CREATE POLICY "Authenticated users can upload 5b60n4_0" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Allow public read access" ON storage.objects;
CREATE POLICY "Allow public read access" ON storage.objects
  FOR SELECT USING (bucket_id = 'avatars');

UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL
WHERE id IN ('avatars', 'task-images');
