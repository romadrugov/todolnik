-- list_collaborators was subscribed in useRealtime but missing from supabase_realtime publication,
-- which can cause Realtime CHANNEL_ERROR / binding issues. Safe idempotent add.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'list_collaborators'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.list_collaborators;
  END IF;
END
$$;
