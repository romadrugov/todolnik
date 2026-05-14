-- P0.4: merge_task_completion — только authenticated (и service_role), без PUBLIC/anon;
-- внутри: p_user_id = auth.uid() для клиента; доступ к задаче как у RLS tasks (владелец списка или accepted admin/edit).

CREATE OR REPLACE FUNCTION public.merge_task_completion(
  p_task_id uuid,
  p_date text,
  p_user_id uuid,
  p_completed boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r tasks%rowtype;
  new_completed_on jsonb;
  new_completed_by jsonb;
  new_ack_by jsonb;
  cur_ids text[];
  merged_ids text[];
  completed_on_col_type regtype;
  jwt_role text;
BEGIN
  jwt_role := COALESCE(current_setting('request.jwt.claim.role', true), '');

  IF jwt_role <> 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'merge_task_completion: authentication required';
    END IF;
    IF p_user_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'merge_task_completion: p_user_id must match caller';
    END IF;
  END IF;

  SELECT * INTO r FROM tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found: %', p_task_id;
  END IF;

  IF jwt_role <> 'service_role' THEN
    IF NOT (
      public.user_owns_list(r.list_id)
      OR EXISTS (
        SELECT 1 FROM public.list_collaborators lc
        WHERE lc.list_id = r.list_id
          AND lc.user_id = auth.uid()
          AND lc.status = 'accepted'
          AND lc.role IN ('admin', 'edit')
      )
    ) THEN
      RAISE EXCEPTION 'merge_task_completion: not allowed for this task';
    END IF;
  END IF;

  -- Always produce jsonb (avoids "CASE types jsonb and date[] cannot be matched" when column is date[])
  new_completed_on := CASE WHEN r.completed_on IS NULL THEN '[]'::jsonb ELSE to_jsonb(r.completed_on) END;
  new_completed_by := COALESCE(r.completed_by, '{}');
  new_ack_by := COALESCE(r.acknowledged_by, '{}');
  completed_on_col_type := pg_typeof(r.completed_on);

  IF p_completed THEN
    -- Add date to completed_on if missing (completed_on is jsonb array of date strings)
    IF jsonb_typeof(new_completed_on) <> 'array' THEN
      new_completed_on := jsonb_build_array(p_date);
    ELSIF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(new_completed_on) AS elem WHERE elem = p_date) THEN
      new_completed_on := new_completed_on || to_jsonb(p_date);
    END IF;

    -- Merge user into completed_by for this date (from completed_by + acknowledged_by + new user)
    cur_ids := public.task_completion_by_to_ids(new_completed_by -> p_date) ||
               public.task_completion_by_to_ids(new_ack_by -> p_date);
    merged_ids := ARRAY(SELECT DISTINCT unnest(cur_ids || ARRAY[p_user_id::text]));
    IF array_length(merged_ids, 1) = 1 THEN
      new_completed_by := jsonb_set(COALESCE(new_completed_by, '{}'), ARRAY[p_date], to_jsonb(merged_ids[1]));
    ELSE
      new_completed_by := jsonb_set(COALESCE(new_completed_by, '{}'), ARRAY[p_date], to_jsonb(merged_ids));
    END IF;
    -- Optionally add to acknowledged_by if not already (for app semantics)
    cur_ids := public.task_completion_by_to_ids(new_ack_by -> p_date);
    IF NOT (p_user_id::text = ANY(cur_ids)) THEN
      merged_ids := ARRAY(SELECT DISTINCT unnest(cur_ids || ARRAY[p_user_id::text]));
      new_ack_by := jsonb_set(COALESCE(new_ack_by, '{}'), ARRAY[p_date], to_jsonb(merged_ids));
    END IF;
  ELSE
    -- Remove user from completed_by for this date; preserve others in acknowledged_by when removing date (all-mode uncomplete)
    cur_ids := public.task_completion_by_to_ids(new_completed_by -> p_date);
    merged_ids := ARRAY(SELECT unnest(cur_ids) EXCEPT SELECT p_user_id::text);
    IF array_length(merged_ids, 1) IS NULL OR array_length(merged_ids, 1) = 0 THEN
      new_completed_by := new_completed_by - p_date;
      -- Remove date from completed_on; keep other users in acknowledged_by so they still see their checkmark
      new_completed_on := (
        SELECT jsonb_agg(elem ORDER BY ord)
        FROM jsonb_array_elements_text(new_completed_on) WITH ORDINALITY AS t(elem, ord)
        WHERE elem <> p_date
      );
      IF new_completed_on IS NULL THEN
        new_completed_on := '[]'::jsonb;
      END IF;
    ELSIF array_length(merged_ids, 1) = 1 THEN
      new_completed_by := jsonb_set(new_completed_by, ARRAY[p_date], to_jsonb(merged_ids[1]));
    ELSE
      new_completed_by := jsonb_set(new_completed_by, ARRAY[p_date], to_jsonb(merged_ids));
    END IF;
    cur_ids := public.task_completion_by_to_ids(new_ack_by -> p_date);
    cur_ids := ARRAY(SELECT unnest(cur_ids) EXCEPT SELECT p_user_id::text);
    IF array_length(cur_ids, 1) IS NULL OR array_length(cur_ids, 1) = 0 THEN
      new_ack_by := new_ack_by - p_date;
    ELSE
      new_ack_by := jsonb_set(new_ack_by, ARRAY[p_date], to_jsonb(cur_ids));
    END IF;
  END IF;

  IF completed_on_col_type = 'jsonb'::regtype THEN
    UPDATE tasks
    SET completed_on = new_completed_on,
        completed_by = new_completed_by,
        acknowledged_by = new_ack_by
    WHERE id = p_task_id;
  ELSIF completed_on_col_type = 'date[]'::regtype THEN
    UPDATE tasks
    SET completed_on = (SELECT array_agg(elem::date ORDER BY ord) FROM jsonb_array_elements_text(new_completed_on) WITH ORDINALITY AS t(elem, ord)),
        completed_by = new_completed_by,
        acknowledged_by = new_ack_by
    WHERE id = p_task_id;
  ELSE
    UPDATE tasks
    SET completed_on = (SELECT array_agg(elem ORDER BY ord) FROM jsonb_array_elements_text(new_completed_on) WITH ORDINALITY AS t(elem, ord)),
        completed_by = new_completed_by,
        acknowledged_by = new_ack_by
    WHERE id = p_task_id;
  END IF;

  RETURN jsonb_build_object(
    'completed_on', new_completed_on,
    'completed_by', new_completed_by,
    'acknowledged_by', new_ack_by
  );
END;
$$;

COMMENT ON FUNCTION public.merge_task_completion(uuid, text, uuid, boolean) IS
  'Merge one user completion for a task/date. authenticated: p_user_id must be auth.uid(); caller must own list or be accepted admin/edit collaborator. service_role: unrestricted merge for server-side use.';

REVOKE ALL ON FUNCTION public.merge_task_completion(uuid, text, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.merge_task_completion(uuid, text, uuid, boolean) FROM anon;

GRANT EXECUTE ON FUNCTION public.merge_task_completion(uuid, text, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_task_completion(uuid, text, uuid, boolean) TO service_role;
