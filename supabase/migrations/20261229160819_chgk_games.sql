-- Games of the ChGK player (public/chgk_new.html).
-- By the owner's decision the list is shared: anyone who opens the player can read, add and change games.
-- Nothing else in the database becomes reachable through this table.
create table if not exists public.chgk_games (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  questions integer not null default 0,
  data jsonb not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chgk_games_title_length check (char_length(title) <= 300),
  constraint chgk_games_questions_range check (questions between 0 and 10000),
  constraint chgk_games_data_shape check (coalesce(
    jsonb_typeof(data) = 'object' and jsonb_typeof(data -> 'info') = 'object' and jsonb_typeof(data -> 'questions') = 'array', false)),
  constraint chgk_games_data_size check (octet_length(data::text) <= 5242880)
);
create index if not exists chgk_games_updated on public.chgk_games (updated_at desc) where not hidden;

alter table public.chgk_games enable row level security;
revoke all on public.chgk_games from anon, authenticated;
-- No delete: the player only hides a game, so a mistaken removal can be undone in the database.
grant select on public.chgk_games to anon, authenticated;
grant insert (title, questions, data), update (title, questions, data, hidden) on public.chgk_games to anon, authenticated;

drop policy if exists chgk_games_read on public.chgk_games;
create policy chgk_games_read on public.chgk_games for select to anon, authenticated using (true);
drop policy if exists chgk_games_add on public.chgk_games;
create policy chgk_games_add on public.chgk_games for insert to anon, authenticated with check (true);
drop policy if exists chgk_games_change on public.chgk_games;
create policy chgk_games_change on public.chgk_games for update to anon, authenticated using (true) with check (true);

-- Keeps the change time honest and stops a runaway script from filling the shared database.
create or replace function public.chgk_games_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if (tg_op = 'INSERT' and (select count(*) from public.chgk_games) >= 300)
    or pg_total_relation_size('public.chgk_games') > 200 * 1024 * 1024 then
    raise exception 'too many games' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function public.chgk_games_guard() from public, anon, authenticated;
drop trigger if exists chgk_games_guard on public.chgk_games;
create trigger chgk_games_guard before insert or update on public.chgk_games
  for each row execute function public.chgk_games_guard();
