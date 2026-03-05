-- Allow intentional removal of dates from completed_on (uncomplete in "all" mode).
-- When NEW.completed_on is a subset of OLD (client removed dates), use NEW so uncomplete is persisted.
-- Otherwise keep merging (union) for concurrent completions.

CREATE OR REPLACE FUNCTION public.tasks_merge_completion_on_update()
RETURNS trigger AS $$
DECLARE
  merged_on text[];
  old_on_jsonb jsonb;
  new_on_jsonb jsonb;
  old_arr text[];
  new_arr text[];
  new_is_subset boolean;
BEGIN
  IF NEW.completed_on IS NOT NULL OR OLD.completed_on IS NOT NULL
     OR NEW.completed_by IS NOT NULL OR OLD.completed_by IS NOT NULL THEN

    -- Get OLD and NEW as text[] for comparison
    IF pg_typeof(OLD.completed_on) = 'jsonb'::regtype THEN
      old_on_jsonb := COALESCE(OLD.completed_on, '[]'::jsonb);
      new_on_jsonb := COALESCE(NEW.completed_on, '[]'::jsonb);
      SELECT array_agg(elem ORDER BY elem) INTO old_arr
        FROM jsonb_array_elements_text(old_on_jsonb) AS elem;
      SELECT array_agg(elem ORDER BY elem) INTO new_arr
        FROM jsonb_array_elements_text(new_on_jsonb) AS elem;
    ELSIF pg_typeof(OLD.completed_on) = 'date[]'::regtype THEN
      SELECT array_agg(to_char(x, 'YYYY-MM-DD') ORDER BY x) INTO old_arr
        FROM unnest(COALESCE(OLD.completed_on, ARRAY[]::date[])) AS x;
      SELECT array_agg(to_char(x, 'YYYY-MM-DD') ORDER BY x) INTO new_arr
        FROM unnest(COALESCE(NEW.completed_on, ARRAY[]::date[])) AS x;
    ELSE
      old_arr := COALESCE(OLD.completed_on, ARRAY[]::text[]);
      new_arr := COALESCE(NEW.completed_on, ARRAY[]::text[]);
    END IF;

    old_arr := COALESCE(old_arr, ARRAY[]::text[]);
    new_arr := COALESCE(new_arr, ARRAY[]::text[]);

    -- Allow removal: use NEW when NEW is a proper subset of OLD (client removed dates)
    new_is_subset := (
      COALESCE(array_length(new_arr, 1), 0) < COALESCE(array_length(old_arr, 1), 0)
      AND (SELECT COALESCE(bool_and(elem = ANY(old_arr)), true) FROM unnest(new_arr) AS elem)
    );

    IF new_is_subset THEN
      -- Intentional removal: client sent fewer dates, use NEW
      merged_on := new_arr;
    ELSE
      -- Merge (union) for concurrent completions
      IF pg_typeof(OLD.completed_on) = 'jsonb'::regtype THEN
        old_on_jsonb := COALESCE(OLD.completed_on, '[]'::jsonb);
        new_on_jsonb := COALESCE(NEW.completed_on, '[]'::jsonb);
        SELECT array_agg(DISTINCT elem ORDER BY elem) INTO merged_on
        FROM (
          SELECT jsonb_array_elements_text(old_on_jsonb) AS elem
          UNION
          SELECT jsonb_array_elements_text(new_on_jsonb) AS elem
        ) AS s(elem);
      ELSIF pg_typeof(OLD.completed_on) = 'date[]'::regtype THEN
        SELECT array_agg(DISTINCT elem ORDER BY elem) INTO merged_on
        FROM (
          SELECT to_char(unnest(COALESCE(OLD.completed_on, ARRAY[]::date[])), 'YYYY-MM-DD') AS elem
          UNION
          SELECT to_char(unnest(COALESCE(NEW.completed_on, ARRAY[]::date[])), 'YYYY-MM-DD') AS elem
        ) AS s(elem);
      ELSE
        SELECT array_agg(DISTINCT d ORDER BY d) INTO merged_on
        FROM unnest(
          COALESCE(OLD.completed_on, ARRAY[]::text[]) ||
          COALESCE(NEW.completed_on, ARRAY[]::text[])
        ) AS d;
      END IF;
    END IF;

    merged_on := COALESCE(merged_on, ARRAY[]::text[]);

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

COMMENT ON FUNCTION public.tasks_merge_completion_on_update() IS
  'Merges completed_on (union) unless NEW is a proper subset of OLD (intentional uncomplete); merges completed_by per date.';
