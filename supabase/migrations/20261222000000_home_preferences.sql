-- Independent settings prevent a change to one habit display from overwriting
-- another habit's display or the dashboard order. Old clients remain compatible.
create table if not exists public.home_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb not null,
  primary key (user_id, key),
  constraint home_preferences_value_shape check (
    (key = 'order' and jsonb_typeof(value) = 'array')
    or (key like 'habit:%' and jsonb_typeof(value) = 'object')
  )
);
alter table public.home_preferences enable row level security;
revoke all on public.home_preferences from anon, authenticated;
grant select, insert, update on public.home_preferences to authenticated;
drop policy if exists home_preferences_select_own on public.home_preferences;
create policy home_preferences_select_own on public.home_preferences for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists home_preferences_insert_own on public.home_preferences;
create policy home_preferences_insert_own on public.home_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists home_preferences_update_own on public.home_preferences;
create policy home_preferences_update_own on public.home_preferences for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'home_preferences') then
    alter publication supabase_realtime add table public.home_preferences;
  end if;
end $$;
