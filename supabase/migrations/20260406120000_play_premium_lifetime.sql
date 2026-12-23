-- Lifetime premium grant from Google Play (server-side verified via Edge Function + Play Developer API).
-- Client never calls grant_premium_play_lifetime; only service_role (Edge).

-- =============================================================================
-- 1. Bind purchase_token to user (prevent re-linking token to another account)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.play_purchase_entitlements (
  purchase_token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_play_purchase_entitlements_user
  ON public.play_purchase_entitlements (user_id);
ALTER TABLE public.play_purchase_entitlements ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.play_purchase_entitlements IS 'Google Play purchase tokens bound to user after server verification; no client access.';
-- =============================================================================
-- 2. RPC: grant lifetime premium (expiry far future), source play — service_role only
-- =============================================================================
CREATE OR REPLACE FUNCTION public.grant_premium_play_lifetime(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_exp timestamptz := '2099-12-31 23:59:59+00'::timestamptz;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_user');
  END IF;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_user_id;
  IF v_email IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'user_not_found');
  END IF;

  PERFORM set_config('app.allow_premium_change', 'true', true);

  INSERT INTO public.user_profiles (id, email, premium_expires_at, premium_started_at, premium_source, created_at, updated_at)
  VALUES (p_user_id, v_email, v_exp, now(), 'play', now(), now())
  ON CONFLICT (id) DO UPDATE SET
    premium_expires_at = GREATEST(
      COALESCE(public.user_profiles.premium_expires_at, '-infinity'::timestamptz),
      v_exp
    ),
    premium_started_at = COALESCE(public.user_profiles.premium_started_at, now()),
    premium_source = 'play',
    updated_at = now();

  PERFORM set_config('app.allow_premium_change', 'false', true);

  RETURN jsonb_build_object('ok', true);
END;
$$;
COMMENT ON FUNCTION public.grant_premium_play_lifetime(uuid) IS 'Sets lifetime-style premium (2099 expiry) from Google Play; Edge only.';
REVOKE ALL ON FUNCTION public.grant_premium_play_lifetime(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_premium_play_lifetime(uuid) TO service_role;
