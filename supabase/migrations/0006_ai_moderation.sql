-- 0006_ai_moderation.sql
-- Adds server-side AI verification tracking, prevents unverified ads from becoming ACTIVE,
-- and excludes REJECTED drafts from consuming the user's 3-free-ad monthly quota.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS ai_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_moderation_status text NOT NULL DEFAULT 'PENDING'
    CHECK (ai_moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  ADD COLUMN IF NOT EXISTS ai_moderation_reason text,
  ADD COLUMN IF NOT EXISTS ai_provider text,
  ADD COLUMN IF NOT EXISTS ai_checked_at timestamptz;

-- Mark existing seeded / previously active listings as verified
UPDATE public.listings
   SET ai_verified = true,
       ai_moderation_status = 'APPROVED',
       ai_provider = COALESCE(ai_provider, 'seed-verified'),
       ai_checked_at = COALESCE(ai_checked_at, now())
 WHERE status IN ('ACTIVE', 'SOLD')
   AND ai_verified = false;

-- Update 3-free-ad quota check so AI-rejected drafts do not burn free slots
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
     AND status NOT IN ('DELETED', 'REJECTED')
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
     AND status NOT IN ('DELETED', 'REJECTED')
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

-- Trigger ensuring ads start PENDING and cannot self-verify without moderate-listing Edge Function (service_role)
CREATE OR REPLACE FUNCTION public.guard_listing_moderation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('role', true), '') = 'service_role'
     OR COALESCE(current_setting('app.allow_ai_verify', true), '0') = '1' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.status := 'PENDING';
    NEW.ai_verified := false;
    NEW.ai_moderation_status := 'PENDING';
    NEW.ai_moderation_reason := NULL;
    NEW.ai_provider := NULL;
    NEW.ai_checked_at := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.title IS DISTINCT FROM OLD.title
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.images IS DISTINCT FROM OLD.images
       OR NEW.subcategory IS DISTINCT FROM OLD.subcategory THEN
      NEW.status := 'PENDING';
      NEW.ai_verified := false;
      NEW.ai_moderation_status := 'PENDING';
      NEW.ai_moderation_reason := NULL;
      NEW.ai_provider := NULL;
      NEW.ai_checked_at := NULL;
      RETURN NEW;
    END IF;

    -- Prevent setting ACTIVE unless listing was already AI-verified
    IF NEW.status = 'ACTIVE' AND (OLD.ai_verified IS NOT TRUE OR OLD.ai_moderation_status <> 'APPROVED') THEN
      RAISE EXCEPTION 'AI_VERIFICATION_REQUIRED: Listing must pass AI verification before going live.'
        USING ERRCODE = 'P0001';
    END IF;

    -- Lock moderation audit columns against client tampering
    NEW.ai_verified := OLD.ai_verified;
    NEW.ai_moderation_status := OLD.ai_moderation_status;
    NEW.ai_moderation_reason := OLD.ai_moderation_reason;
    NEW.ai_provider := OLD.ai_provider;
    NEW.ai_checked_at := OLD.ai_checked_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_listing_moderation ON public.listings;
CREATE TRIGGER trg_guard_listing_moderation
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_listing_moderation();
