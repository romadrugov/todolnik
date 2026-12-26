-- Moved occurrences of a repeating task: {"2027-01-04": "2027-01-06"} means that the one of January 4 is done on January 6.
-- Until now a move was kept in `due_date`, which hid all occurrences before it. Clients that do not know the column
-- neither read nor write it: they show the task on its usual day.
set local lock_timeout = '5s';
alter table public.tasks
  add column if not exists moved_days jsonb check (jsonb_typeof(moved_days) = 'object');
comment on column public.tasks.moved_days is 'Moved occurrences of a repeating task: usual day to new day, both YYYY-MM-DD. Null: none.';
