-- 0004_subscriptions_and_perf.sql
-- Adds performance indexes, ₹59/month subscription table, 3-free-ad quota trigger,
-- featured boost protection trigger, and authenticated RPCs.

-- 1. Performance indexes for fast feed & quota queries
CREATE INDEX IF NOT EXISTS idx_listings_active_feed
  ON public.listings (status, is_featured DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_listings_seller_recent
  ON public.listings (seller_id, created_at DESC)
  WHERE status <> 'DELETED';

-- 2. Subscriptions table (BechDe Pro Monthly - ₹59/month)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_name text NOT NULL DEFAULT 'BechDe Pro Monthly',
  price_inr integer NOT NULL DEFAULT 59,
  extra_ad_quota integer NOT NULL DEFAULT 5,
  boost_quota integer NOT NULL DEFAULT 2,
  boosts_used integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (status IN ('PENDING_PAYMENT', 'ACTIVE', 'REJECTED', 'EXPIRED')),
  payment_method text NOT NULL DEFAULT 'UPI'
    CHECK (payment_method IN ('UPI', 'PLAY_BILLING')),
  payment_ref text,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status
  ON public.subscriptions (user_id, status, expires_at DESC);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own subscriptions" ON public.subscriptions;
CREATE POLICY "Users can view own subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can submit pending UPI subscription" ON public.subscriptions;
CREATE POLICY "Users can submit pending UPI subscription"
  ON public.subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND status = 'PENDING_PAYMENT'
    AND boosts_used = 0
    AND price_inr = 59
    AND extra_ad_quota = 5
    AND boost_quota = 2
  );

-- 3. Auto-update updated_at on subscriptions
CREATE OR REPLACE FUNCTION public.touch_subscription_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_subscription_updated_at();

-- 4. Server-side 3-free-ad limit trigger (rolling 30-day window)
CREATE OR REPLACE FUNCTION public.enforce_listing_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_used_30d integer;
  v_extra_quota integer;
  v_total_limit integer;
BEGIN
  SELECT COUNT(*)::integer
    INTO v_used_30d
    FROM public.listings
   WHERE seller_id = NEW.seller_id
     AND status <> 'DELETED'
     AND created_at >= now() - interval '30 days';

  SELECT COALESCE(MAX(s.extra_ad_quota), 0)
    INTO v_extra_quota
    FROM public.subscriptions s
   WHERE s.user_id = NEW.seller_id
     AND s.status = 'ACTIVE'
     AND (s.expires_at IS NULL OR s.expires_at > now());

  v_total_limit := 3 + v_extra_quota;

  IF v_used_30d >= v_total_limit THEN
    RAISE EXCEPTION 'AD_LIMIT_REACHED: Free limit of 3 ads reached. Upgrade to BechDe Pro (₹59/mo) to post more ads.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_listing_quota ON public.listings;
CREATE TRIGGER trg_enforce_listing_quota
  BEFORE INSERT ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_listing_quota();

-- 5. Guard is_featured so users cannot self-promote without using a boost via RPC
CREATE OR REPLACE FUNCTION public.guard_listing_featured()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('app.allow_feature_update', true), '0') = '1' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_featured IS DISTINCT FROM false THEN
      NEW.is_featured := false;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_featured IS DISTINCT FROM OLD.is_featured THEN
      RAISE EXCEPTION 'FEATURE_GUARD: Use boost_listing RPC with an active BechDe Pro subscription to feature an ad.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_listing_featured ON public.listings;
CREATE TRIGGER trg_guard_listing_featured
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_listing_featured();

-- 6. Authenticated RPCs
CREATE OR REPLACE FUNCTION public.get_my_quota()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_used_30d integer;
  v_active_sub record;
  v_pending_sub record;
  v_extra_quota integer := 0;
  v_boost_quota integer := 0;
  v_boosts_used integer := 0;
  v_total_limit integer := 3;
  v_has_active boolean := false;
  v_expires_at timestamptz := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COUNT(*)::integer
    INTO v_used_30d
    FROM public.listings
   WHERE seller_id = v_uid
     AND status <> 'DELETED'
     AND created_at >= now() - interval '30 days';

  SELECT id, plan_name, price_inr, extra_ad_quota, boost_quota, boosts_used, expires_at
    INTO v_active_sub
    FROM public.subscriptions
   WHERE user_id = v_uid
     AND status = 'ACTIVE'
     AND (expires_at IS NULL OR expires_at > now())
   ORDER BY expires_at DESC NULLS LAST, created_at DESC
   LIMIT 1;

  IF FOUND THEN
    v_has_active := true;
    v_extra_quota := v_active_sub.extra_ad_quota;
    v_boost_quota := v_active_sub.boost_quota;
    v_boosts_used := v_active_sub.boosts_used;
    v_expires_at := v_active_sub.expires_at;
    v_total_limit := 3 + v_extra_quota;
  END IF;

  SELECT id, payment_ref, created_at
    INTO v_pending_sub
    FROM public.subscriptions
   WHERE user_id = v_uid
     AND status = 'PENDING_PAYMENT'
   ORDER BY created_at DESC
   LIMIT 1;

  RETURN jsonb_build_object(
    'free_limit', 3,
    'ads_used_30d', v_used_30d,
    'extra_ad_quota', v_extra_quota,
    'total_ad_limit', v_total_limit,
    'ads_remaining', GREATEST(v_total_limit - v_used_30d, 0),
    'has_active_plan', v_has_active,
    'boost_quota', v_boost_quota,
    'boosts_used', v_boosts_used,
    'boosts_remaining', GREATEST(v_boost_quota - v_boosts_used, 0),
    'expires_at', v_expires_at,
    'pending_subscription', CASE
      WHEN v_pending_sub.id IS NOT NULL THEN jsonb_build_object(
        'id', v_pending_sub.id,
        'payment_ref', v_pending_sub.payment_ref,
        'created_at', v_pending_sub.created_at
      )
      ELSE NULL
    END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_upi_subscription(p_utr text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_utr text := btrim(COALESCE(p_utr, ''));
  v_existing uuid;
  v_new_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF char_length(v_utr) < 8 OR char_length(v_utr) > 40 THEN
    RAISE EXCEPTION 'Please enter a valid UPI UTR/reference number (8-40 characters).';
  END IF;

  SELECT id INTO v_existing
    FROM public.subscriptions
   WHERE user_id = v_uid
     AND (
       (status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > now()))
       OR status = 'PENDING_PAYMENT'
     )
   LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'You already have an active or pending subscription.';
  END IF;

  INSERT INTO public.subscriptions (
    user_id, plan_name, price_inr, extra_ad_quota, boost_quota, boosts_used,
    status, payment_method, payment_ref
  )
  VALUES (
    v_uid, 'BechDe Pro Monthly', 59, 5, 2, 0,
    'PENDING_PAYMENT', 'UPI', v_utr
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'status', 'PENDING_PAYMENT',
    'payment_ref', v_utr
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.boost_listing(p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_listing record;
  v_sub record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, seller_id, status, is_featured
    INTO v_listing
    FROM public.listings
   WHERE id = p_listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing not found';
  END IF;

  IF v_listing.seller_id <> v_uid THEN
    RAISE EXCEPTION 'You can only boost your own ads';
  END IF;

  IF v_listing.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'Only active ads can be boosted to the top';
  END IF;

  IF v_listing.is_featured THEN
    RETURN jsonb_build_object('already_featured', true);
  END IF;

  SELECT id, boost_quota, boosts_used
    INTO v_sub
    FROM public.subscriptions
   WHERE user_id = v_uid
     AND status = 'ACTIVE'
     AND (expires_at IS NULL OR expires_at > now())
     AND boosts_used < boost_quota
   ORDER BY expires_at DESC NULLS LAST, created_at DESC
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOST_LIMIT_REACHED: No top-featured boosts remaining. Upgrade to BechDe Pro (₹59/mo).';
  END IF;

  UPDATE public.subscriptions
     SET boosts_used = boosts_used + 1
   WHERE id = v_sub.id;

  PERFORM set_config('app.allow_feature_update', '1', true);

  UPDATE public.listings
     SET is_featured = true,
         updated_at = now()
   WHERE id = p_listing_id;

  RETURN jsonb_build_object(
    'boosted', true,
    'listing_id', p_listing_id,
    'boosts_remaining', GREATEST(v_sub.boost_quota - (v_sub.boosts_used + 1), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_quota() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_quota() TO authenticated;

REVOKE ALL ON FUNCTION public.submit_upi_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_upi_subscription(text) TO authenticated;

REVOKE ALL ON FUNCTION public.boost_listing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.boost_listing(uuid) TO authenticated;

-- 7. Realtime updates for subscriptions table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'subscriptions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.subscriptions;
  END IF;
END $$;
