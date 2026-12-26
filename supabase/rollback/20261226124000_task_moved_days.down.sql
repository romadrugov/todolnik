-- Deletes the moves kept in the column: those occurrences go back to their usual days.
alter table public.tasks drop column if exists moved_days;
