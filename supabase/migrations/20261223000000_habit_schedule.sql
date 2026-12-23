-- Optional effective-date schedule history. NULL retains daily recurrence.
alter table public.habits add column if not exists schedule jsonb;
