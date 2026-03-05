-- Migration: List collaboration (user_profiles, list_collaborators, owner_id, RLS)
-- Date: 2026-02-04
-- Description: Adds tables and RLS for sharing lists and inviting users.
-- See instructions/collaboration-plan.md for full spec.

-- =============================================================================
-- 1. User profiles (for invite-by-email without exposing auth.users)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profiles are readable" ON public.user_profiles;
CREATE POLICY "Profiles are readable"
  ON public.user_profiles FOR SELECT
  USING (true);

-- =============================================================================
-- 2. List collaborators (invites and roles)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.list_collaborators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES public.lists(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('view', 'admin', 'edit')),
  invited_by UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(list_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_list_collaborators_list_id ON public.list_collaborators(list_id);
CREATE INDEX IF NOT EXISTS idx_list_collaborators_user_id ON public.list_collaborators(user_id);
CREATE INDEX IF NOT EXISTS idx_list_collaborators_status ON public.list_collaborators(status);

ALTER TABLE public.list_collaborators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can manage collaborators" ON public.list_collaborators;
CREATE POLICY "Owners can manage collaborators"
  ON public.list_collaborators FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.lists
      WHERE lists.id = list_collaborators.list_id
      AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can view own invitations" ON public.list_collaborators;
CREATE POLICY "Users can view own invitations"
  ON public.list_collaborators FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own invitations" ON public.list_collaborators;
CREATE POLICY "Users can update own invitations"
  ON public.list_collaborators FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- =============================================================================
-- 3. Lists: add owner_id
-- =============================================================================
ALTER TABLE public.lists
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

UPDATE public.lists SET owner_id = user_id WHERE owner_id IS NULL;

-- =============================================================================
-- 4. RLS for lists (view own + shared, manage own, editors can update shared)
-- =============================================================================
ALTER TABLE public.lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own lists" ON public.lists;
CREATE POLICY "Users can view own lists"
  ON public.lists FOR SELECT
  USING (auth.uid() = user_id OR auth.uid() = owner_id);

DROP POLICY IF EXISTS "Collaborators can view shared lists" ON public.lists;
CREATE POLICY "Collaborators can view shared lists"
  ON public.lists FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      WHERE list_collaborators.list_id = lists.id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
    )
  );

DROP POLICY IF EXISTS "Owners can manage own lists" ON public.lists;
CREATE POLICY "Owners can manage own lists"
  ON public.lists FOR ALL
  USING (auth.uid() = owner_id OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Editors can update shared lists" ON public.lists;
CREATE POLICY "Editors can update shared lists"
  ON public.lists FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      WHERE list_collaborators.list_id = lists.id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role = 'edit'
    )
  );

-- =============================================================================
-- 5. RLS for tasks (owner + collaborators by role)
-- =============================================================================
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view tasks" ON public.tasks;
CREATE POLICY "Owners can view tasks"
  ON public.tasks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.lists
      WHERE lists.id = tasks.list_id
      AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Collaborators can view tasks in shared lists" ON public.tasks;
CREATE POLICY "Collaborators can view tasks in shared lists"
  ON public.tasks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      JOIN public.lists ON lists.id = list_collaborators.list_id
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
    )
  );

DROP POLICY IF EXISTS "Owners can manage tasks" ON public.tasks;
CREATE POLICY "Owners can manage tasks"
  ON public.tasks FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.lists
      WHERE lists.id = tasks.list_id
      AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Collaborators can manage tasks" ON public.tasks;
CREATE POLICY "Collaborators can manage tasks"
  ON public.tasks FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role IN ('admin', 'edit')
    )
  );

DROP POLICY IF EXISTS "Collaborators can update tasks" ON public.tasks;
CREATE POLICY "Collaborators can update tasks"
  ON public.tasks FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role IN ('admin', 'edit')
    )
  );

DROP POLICY IF EXISTS "Editors can delete tasks" ON public.tasks;
CREATE POLICY "Editors can delete tasks"
  ON public.tasks FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.list_collaborators
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role IN ('admin', 'edit')
    )
  );
