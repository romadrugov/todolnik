-- Additive only. Existing habits and their ownership policies are unchanged.
alter table public.habits
  add column if not exists health_connect jsonb,
  add column if not exists health_water_events jsonb;
