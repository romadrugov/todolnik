-- Closes access holes without changing what the current web and Android clients can do.
-- Undo: supabase/rollback/20261223162012_access_fixes.down.sql

SET LOCAL lock_timeout = '5s';

-- 1. list_collaborators: an invitee may change only their own status.
--    The row policy lets them update the whole row, so the columns are checked here.
CREATE OR REPLACE FUNCTION public.list_collaborators_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- service_role and migrations are not limited.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Only the invited person can accept.
    NEW.status := 'pending';
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.list_id IS DISTINCT FROM OLD.list_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'list_collaborators: list and user cannot be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted'
     AND OLD.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'list_collaborators: only the invited user can accept' USING ERRCODE = '42501';
  END IF;

  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.invited_by IS DISTINCT FROM OLD.invited_by)
     AND NOT public.user_owns_list(OLD.list_id) THEN
    RAISE EXCEPTION 'list_collaborators: only the list owner can change the role' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS list_collaborators_guard ON public.list_collaborators;
CREATE TRIGGER list_collaborators_guard
  BEFORE INSERT OR UPDATE ON public.list_collaborators
  FOR EACH ROW
  EXECUTE FUNCTION public.list_collaborators_guard();

-- 2. lists: the owner cannot be changed from a client.
--    The clients send user_id = current user on every list update, also for shared lists,
--    so the old owner is kept silently. An error here would break those updates.
CREATE OR REPLACE FUNCTION public.lists_keep_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.user_id := OLD.user_id;
    NEW.owner_id := COALESCE(OLD.owner_id, OLD.user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lists_keep_owner ON public.lists;
CREATE TRIGGER lists_keep_owner
  BEFORE UPDATE ON public.lists
  FOR EACH ROW
  EXECUTE FUNCTION public.lists_keep_owner();

-- 3. tasks: being the author is not enough to write into a list.
--    Without WITH CHECK a viewer, or anyone who knows a list id, could add tasks to it.
ALTER POLICY "Allow users to manage their own tasks" ON public.tasks
  WITH CHECK (
    auth.uid() = user_id
    AND (
      EXISTS (
        SELECT 1 FROM public.lists
        WHERE lists.id = tasks.list_id
          AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.list_collaborators
        WHERE list_collaborators.list_id = tasks.list_id
          AND list_collaborators.user_id = auth.uid()
          AND list_collaborators.status = 'accepted'
          AND list_collaborators.role IN ('admin', 'edit')
      )
    )
  );

-- 4. Lifetime premium is granted only by verify_play_purchase (service_role).
--    REVOKE FROM PUBLIC was not enough: anon and authenticated had their own grants.
REVOKE ALL ON FUNCTION public.grant_premium_play_lifetime(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_premium_play_lifetime(uuid) TO service_role;

-- 5. Storage: upload only into your own folder, images only, up to 5 MB.
--    The clients send webp or jpeg to "<user id>/...". The two own-folder upload policies stay.
DROP POLICY IF EXISTS "Authenticated users can upload 5b60n4_0" ON storage.objects;
-- Public links keep working without this policy; it only allowed listing everyone's files.
DROP POLICY IF EXISTS "Allow public read access" ON storage.objects;

UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']
WHERE id IN ('avatars', 'task-images');
