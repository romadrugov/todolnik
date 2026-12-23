-- Account settings (accent color, week start, home layout, carry forward) are stored as
-- `setting:<name>` rows with a plain value. Existing rows and older clients are not affected:
-- they only read and write `order` and `habit:%`.
alter table public.home_preferences drop constraint if exists home_preferences_value_shape;
alter table public.home_preferences add constraint home_preferences_value_shape check (
  (key = 'order' and jsonb_typeof(value) = 'array')
  or (key like 'habit:%' and jsonb_typeof(value) = 'object')
  or (key like 'setting:%' and jsonb_typeof(value) in ('string', 'number', 'boolean'))
);
