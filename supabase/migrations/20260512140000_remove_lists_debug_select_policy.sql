-- P0.1: Remove accidental debug RLS policy on public.lists.
-- It used USING (true) and allowed broad SELECT; see docs/supabase_plan.md.

DROP POLICY IF EXISTS "Lists: allow all select (debug)" ON public.lists;
