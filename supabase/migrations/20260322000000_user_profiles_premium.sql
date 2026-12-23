-- Premium subscription fields on user_profiles (server source of truth).
-- Client cannot change premium_* directly; use RPC activate_secret_tap_premium() or service role.

-- =============================================================================
-- 1. Columns
-- =============================================================================
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS premium_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS premium_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS premium_source TEXT;
COMMENT ON COLUMN public.user_profiles.premium_expires_at IS 'When current premium access ends; NULL = not premium.';
COMMENT ON COLUMN public.user_profiles.premium_started_at IS 'First time user became premium (any source); NULL = never.';
COMMENT ON COLUMN public.user_profiles.premium_source IS 'Last grant source: secret_tap, stripe, play, appstore, manual, etc.';
CREATE INDEX IF NOT EXISTS idx_user_profiles_premium_expires
  ON public.user_profiles (premium_expires_at)
  WHERE premium_expires_at IS NOT NULL;
-- =============================================================================
-- 2. Guard: block direct client updates to premium_* (allow service_role + RPC flag)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.user_profiles_premium_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF current_setting('app.allow_premium_change', true) = 'true' THEN
    RETURN NEW;
  END IF;
  -- Block self-insert with forged premium_* (client INSERT policy allows own row)
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL AND NEW.id = auth.uid() THEN
    IF NEW.premium_expires_at IS NOT NULL OR NEW.premium_started_at IS NOT NULL OR NEW.premium_source IS NOT NULL THEN
      NEW.premium_expires_at := NULL;
      NEW.premium_started_at := NULL;
      NEW.premium_source := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND auth.uid() IS NOT NULL
     AND NEW.id = auth.uid()
     AND (
       NEW.premium_expires_at IS DISTINCT FROM OLD.premium_expires_at
       OR NEW.premium_started_at IS DISTINCT FROM OLD.premium_started_at
       OR NEW.premium_source IS DISTINCT FROM OLD.premium_source
     )
  THEN
    NEW.premium_expires_at := OLD.premium_expires_at;
    NEW.premium_started_at := OLD.premium_started_at;
    NEW.premium_source := OLD.premium_source;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_profiles_premium_guard ON public.user_profiles;
CREATE TRIGGER user_profiles_premium_guard
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.user_profiles_premium_guard();
-- =============================================================================
-- 3. RPC: secret 10-tap — +30 days, source secret_tap (stacks from max(now, expiry))
-- =============================================================================
CREATE OR REPLACE FUNCTION public.activate_secret_tap_premium()
RETURNS TABLE (
  premium_expires_at timestamptz,
  premium_started_at timestamptz,
  premium_source text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = v_uid;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'User email not found';
  END IF;

  PERFORM set_config('app.allow_premium_change', 'true', true);

  INSERT INTO public.user_profiles (id, email, premium_expires_at, premium_started_at, premium_source, created_at, updated_at)
  VALUES (v_uid, v_email, now() + interval '30 days', now(), 'secret_tap', now(), now())
  ON CONFLICT (id) DO UPDATE SET
    premium_expires_at = GREATEST(COALESCE(user_profiles.premium_expires_at, '-infinity'::timestamptz), now()) + interval '30 days',
    premium_started_at = COALESCE(user_profiles.premium_started_at, now()),
    premium_source = 'secret_tap',
    updated_at = now();

  PERFORM set_config('app.allow_premium_change', 'false', true);

  RETURN QUERY
  SELECT up.premium_expires_at, up.premium_started_at, up.premium_source
  FROM public.user_profiles up
  WHERE up.id = v_uid;
END;
$$;
COMMENT ON FUNCTION public.activate_secret_tap_premium() IS 'Adds 30 days premium (stacking from max(now, current expiry)); source secret_tap.';
GRANT EXECUTE ON FUNCTION public.activate_secret_tap_premium() TO authenticated;
