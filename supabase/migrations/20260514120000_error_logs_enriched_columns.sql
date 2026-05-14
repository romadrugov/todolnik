-- Richer client error reports: stable fingerprint, app version, structured context.

ALTER TABLE public.error_logs
  ADD COLUMN IF NOT EXISTS fingerprint text,
  ADD COLUMN IF NOT EXISTS app_version text,
  ADD COLUMN IF NOT EXISTS context jsonb;

COMMENT ON COLUMN public.error_logs.fingerprint IS
  'Stable grouping key from client (e.g. load_user_data_parallel_timeout); optional.';
COMMENT ON COLUMN public.error_logs.app_version IS
  'App release version from build.';
COMMENT ON COLUMN public.error_logs.context IS
  'Structured JSON from client: phase, timings, channel name, etc.';

CREATE INDEX IF NOT EXISTS idx_error_logs_fingerprint_created_at
  ON public.error_logs (fingerprint, created_at DESC);
