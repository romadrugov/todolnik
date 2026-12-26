-- Deletes the times and deadlines that were set. Reminders stay.
alter table public.tasks drop column if exists due_time, drop column if exists deadline;
