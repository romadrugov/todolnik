-- completed_on must be text[] or jsonb so the client (sending string dates) and RPC/trigger work.
-- If the column is date[], convert to text[] (YYYY-MM-DD strings).
-- USING cannot contain a subquery, so we use a helper function.

CREATE OR REPLACE FUNCTION public._migrate_completed_on_date_to_text(d date[])
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE WHEN $1 IS NULL THEN ARRAY[]::text[]
  ELSE ARRAY(SELECT to_char(x, 'YYYY-MM-DD') FROM unnest($1) AS x)
  END;
$$;

DO $$
DECLARE
  col_typ regtype;
BEGIN
  SELECT a.atttypid::regtype INTO col_typ
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relname = 'tasks' AND n.nspname = 'public' AND a.attname = 'completed_on' AND NOT a.attisdropped;
  IF col_typ = 'date[]'::regtype THEN
    ALTER TABLE public.tasks
    ALTER COLUMN completed_on TYPE text[]
    USING (public._migrate_completed_on_date_to_text(completed_on));
  END IF;
END $$;

DROP FUNCTION IF EXISTS public._migrate_completed_on_date_to_text(date[]);
