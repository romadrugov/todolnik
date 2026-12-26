-- The time of a task and its deadline. `reminder` stays the moment of the notification, so clients that
-- do not know the new columns keep working: they neither read nor write them.
alter table public.tasks
  add column if not exists due_time text check (due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists deadline date;
comment on column public.tasks.due_time is 'HH:mm when the task happens. Null with a reminder: made by an older client, the time is that of the reminder.';
comment on column public.tasks.deadline is 'The last day the task still makes sense. Not used for repeating tasks.';
