#!/usr/bin/env bash
# Builds the schema in a throwaway local Postgres and runs the access tests.
# Usage: supabase/tests/run.sh   (needs initdb/pg_ctl/psql; PG_BIN overrides their folder)
# ROLLBACK=<file in supabase/rollback> undoes a migration before the tests.
# STOP_BEFORE=<migration version> applies only earlier migrations; SKIP_TESTS=1 only builds the schema.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
bin="${PG_BIN:-/usr/lib/postgresql/16/bin}"
data="$(mktemp -d)"
trap '"$bin/pg_ctl" -D "$data/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$data"' EXIT
"$bin/initdb" -D "$data/db" -U postgres -A trust >/dev/null
"$bin/pg_ctl" -D "$data/db" -o "-k $data -c listen_addresses=''" -l "$data/log" -w start >/dev/null
run() { PGOPTIONS='-c client_min_messages=warning' "$bin/psql" -h "$data" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

run -f "$root/supabase/tests/baseline.sql"
for f in habits-table-setup habits-add-unit-field habits-add-streak-fields habits-add-goal-approach; do
  run -f "$root/docs/sql/$f.sql"
done
run -c 'ALTER PUBLICATION supabase_realtime ADD TABLE public.habits'
run -c "CREATE TABLE public.error_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL, level text NOT NULL CHECK (level IN ('error','warn')), message text NOT NULL, error_data jsonb, location text, user_agent text, url text, created_at timestamptz DEFAULT now())"
run -f "$root/supabase/migrations/add_reset_challenge_on_failure.sql"

for f in "$root"/supabase/migrations/2*.sql; do
  version="$(basename "$f" | cut -d_ -f1)"
  if [[ -n "${STOP_BEFORE:-}" && ! "$version" < "$STOP_BEFORE" ]]; then break; fi
  run -1 -f "$f"
  if [[ "$version" == 20260204000000 ]]; then run -f "$root/supabase/tests/baseline_live_only.sql"; fi
done
if [[ -n "${ROLLBACK:-}" ]]; then run -1 -f "$root/supabase/rollback/$ROLLBACK"; fi
if [[ -n "${HASHES:-}" ]]; then run -At -F $'\t' -f "$HASHES"; fi
if [[ -z "${SKIP_TESTS:-}" ]]; then
  shopt -s nullglob
  for t in "$root"/supabase/tests/*.test.sql; do echo "== $(basename "$t")"; run -At -f "$t"; done
fi
