-- TEST ONLY. Never run against a real Supabase project.
-- Minimal stand-in for Supabase (roles, auth, storage) plus the live objects that no migration creates.
-- Taken from the live schema on 2026-12-23.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT current_setting('request.jwt.claims', true)::jsonb ->> 'role' $$;

CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text, UNIQUE (bucket_id, name));
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
  $$ SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT ALL ON storage.objects, storage.buckets TO anon, authenticated, service_role;
INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', true), ('task-images', 'task-images', true);

CREATE POLICY "Users can delete their own files 5b60n4_0" ON storage.objects FOR DELETE TO authenticated
  USING ((auth.uid())::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete their own files 5b60n4_1" ON storage.objects FOR SELECT TO authenticated
  USING ((auth.uid())::text = (storage.foldername(name))[1]);
CREATE POLICY "Allow authenticated uploads" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND auth.uid() = ((storage.foldername(name))[1])::uuid);
CREATE POLICY "Authenticated users can upload 5b60n4_0" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can upload task images 5b60n4_0" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((auth.uid())::text = (storage.foldername(name))[1]);
CREATE POLICY "Allow public read access" ON storage.objects FOR SELECT USING (bucket_id = 'avatars');
CREATE POLICY "Allow authenticated updates" ON storage.objects FOR UPDATE TO authenticated
  USING (auth.uid() = ((storage.foldername(name))[1])::uuid);

CREATE PUBLICATION supabase_realtime;

CREATE TABLE public.lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  name text NOT NULL,
  color text NOT NULL,
  "textColor" text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  position bigint DEFAULT '0'::bigint,
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE
);
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  list_id uuid NOT NULL REFERENCES public.lists(id) ON DELETE CASCADE,
  title text NOT NULL,
  details text,
  due_date date NOT NULL,
  completed_on text[],
  repeat jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  position bigint DEFAULT '0'::bigint,
  carry_over boolean DEFAULT true,
  subtasks jsonb,
  parent_task_id uuid REFERENCES public.tasks(id) ON DELETE CASCADE,
  reminder text,
  urgency text,
  images text[] DEFAULT '{}'::text[],
  skipped_on text[]
);
CREATE INDEX idx_tasks_skipped_on_gin ON public.tasks USING gin (skipped_on);
CREATE TABLE public.ui_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  expanded_lists jsonb NOT NULL DEFAULT '{}'::jsonb,
  hidden_completed_lists jsonb NOT NULL DEFAULT '{}'::jsonb,
  hidden_subtasks jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  default_list_id text
);

CREATE POLICY "Allow users to manage their own lists" ON public.lists FOR ALL TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Allow users to manage their own tasks" ON public.tasks FOR ALL TO authenticated
  USING (auth.uid() = user_id);
