-- Merge task completion data on UPDATE so that concurrent completions from
-- multiple users (shared lists) are merged instead of overwriting.
-- Without this, User B's UPDATE would overwrite the row and erase User A's
-- completed_on/completed_by, and Realtime would then push that state to A (checkbox disappears).

-- Helper: turn completed_by value (string or jsonb array) into text[] of user ids
CREATE OR REPLACE FUNCTION public.task_completion_by_to_ids(val jsonb)
RETURNS text[] AS $$
  SELECT CASE
    WHEN val IS NULL THEN ARRAY[]::text[]
    WHEN jsonb_typeof(val) = 'array' THEN
      ARRAY(SELECT jsonb_array_elements_text(val))
    WHEN jsonb_typeof(val) = 'string' THEN
      ARRAY[val #>> '{}']
    ELSE ARRAY[]::text[]
  END;
$$ LANGUAGE sql IMMUTABLE;

-- Merge OLD and NEW completed_by and acknowledged_by for dates in merged_completed_on.
-- Union of user ids from all four so both "completer" and "acknowledgers" appear in completed_by.
CREATE OR REPLACE FUNCTION public.merge_task_completed_by(
  old_by jsonb,
  new_by jsonb,
  old_ack jsonb,
  new_ack jsonb,
  merged_dates text[]
)
RETURNS jsonb AS $$
DECLARE
  d text;
  ids_from_completed text[];
  ids_from_ack text[];
  merged_ids text[];
  result jsonb := '{}';
BEGIN
  IF merged_dates IS NULL OR array_length(merged_dates, 1) IS NULL THEN
    RETURN COALESCE(new_by, '{}');
  END IF;

  FOREACH d IN ARRAY merged_dates
  LOOP
    ids_from_completed := ARRAY(
      SELECT DISTINCT unnest(
        public.task_completion_by_to_ids(old_by -> d) ||
        public.task_completion_by_to_ids(new_by -> d)
      )
    );
    ids_from_ack := ARRAY(
      SELECT DISTINCT unnest(
        public.task_completion_by_to_ids(old_ack -> d) ||
        public.task_completion_by_to_ids(new_ack -> d)
      )
    );
    merged_ids := ARRAY(SELECT DISTINCT unnest(ids_from_completed || ids_from_ack));
    IF array_length(merged_ids, 1) > 0 THEN
      IF array_length(merged_ids, 1) = 1 THEN
        result := result || jsonb_build_object(d, merged_ids[1]);
      ELSE
        result := result || jsonb_build_object(d, to_jsonb(merged_ids));
      END IF;
    END IF;
  END LOOP;

  RETURN result;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Trigger: before UPDATE on tasks, merge completed_on and completed_by.
-- Supports both text[] and jsonb for completed_on (Supabase may use either).
CREATE OR REPLACE FUNCTION public.tasks_merge_completion_on_update()
RETURNS trigger AS $$
DECLARE
  merged_on text[];
  old_on_jsonb jsonb;
  new_on_jsonb jsonb;
BEGIN
  -- Only merge when completion-related columns are being updated
  IF NEW.completed_on IS NOT NULL OR OLD.completed_on IS NOT NULL
     OR NEW.completed_by IS NOT NULL OR OLD.completed_by IS NOT NULL THEN

    -- Build merged completed_on as text[] (date strings YYYY-MM-DD)
    IF pg_typeof(OLD.completed_on) = 'jsonb'::regtype THEN
      old_on_jsonb := COALESCE(OLD.completed_on, '[]'::jsonb);
      new_on_jsonb := COALESCE(NEW.completed_on, '[]'::jsonb);
      SELECT array_agg(DISTINCT elem ORDER BY elem)
      INTO merged_on
      FROM (
        SELECT jsonb_array_elements_text(old_on_jsonb) AS elem
        UNION
        SELECT jsonb_array_elements_text(new_on_jsonb) AS elem
      ) AS s(elem);
    ELSIF pg_typeof(OLD.completed_on) = 'date[]'::regtype THEN
      SELECT array_agg(DISTINCT elem ORDER BY elem)
      INTO merged_on
      FROM (
        SELECT to_char(unnest(COALESCE(OLD.completed_on, ARRAY[]::date[])), 'YYYY-MM-DD') AS elem
        UNION
        SELECT to_char(unnest(COALESCE(NEW.completed_on, ARRAY[]::date[])), 'YYYY-MM-DD') AS elem
      ) AS s(elem);
    ELSE
      SELECT array_agg(DISTINCT d ORDER BY d)
      INTO merged_on
      FROM unnest(
        COALESCE(OLD.completed_on, ARRAY[]::text[]) ||
        COALESCE(NEW.completed_on, ARRAY[]::text[])
      ) AS d;
    END IF;

    merged_on := COALESCE(merged_on, ARRAY[]::text[]);

    -- Write back in the same type as the column
    IF pg_typeof(NEW.completed_on) = 'jsonb'::regtype THEN
      NEW.completed_on := to_jsonb(merged_on);
    ELSIF pg_typeof(NEW.completed_on) = 'date[]'::regtype THEN
      NEW.completed_on := ARRAY(SELECT elem::date FROM unnest(merged_on) AS elem);
    ELSE
      NEW.completed_on := merged_on;
    END IF;

    NEW.completed_by := public.merge_task_completed_by(
      COALESCE(OLD.completed_by, '{}'),
      COALESCE(NEW.completed_by, '{}'),
      COALESCE(OLD.acknowledged_by, '{}'),
      COALESCE(NEW.acknowledged_by, '{}'),
      merged_on
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tasks_merge_completion_trigger ON public.tasks;
CREATE TRIGGER tasks_merge_completion_trigger
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.tasks_merge_completion_on_update();

COMMENT ON FUNCTION public.tasks_merge_completion_on_update() IS
  'Merges completed_on (union of dates) and completed_by (union of user ids per date) so shared-list task completions from multiple users are preserved.';
