-- The old check does not allow settings rows, so they are removed first.
-- Each device keeps its own copy of the settings.
delete from public.home_preferences where key like 'setting:%';
alter table public.home_preferences drop constraint if exists home_preferences_value_shape;
alter table public.home_preferences add constraint home_preferences_value_shape check (
  (key = 'order' and jsonb_typeof(value) = 'array')
  or (key like 'habit:%' and jsonb_typeof(value) = 'object')
);
