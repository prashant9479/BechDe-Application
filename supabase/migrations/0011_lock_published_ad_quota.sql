-- 0011_lock_published_ad_quota.sql
-- Closes the delete-and-repost quota bypass loophole:
-- Once a listing is published (ACTIVE/SOLD/ai_verified), its 30-day quota slot is permanently
-- recorded in an immutable append-only ledger so deleting the ad never refunds a free ad slot.

-- 1. Immutable Quota Ledger Table (no ON DELETE CASCADE on listing_id; no client write/delete policies)
CREATE TABLE IF NOT EXISTS public.listing_quota_ledger (
  listing_id uuid PRIMARY KEY,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consumed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_listing_quota_ledger_seller_time
  ON public.listing_quota_ledger (seller_id, consumed_at DESC);

ALTER TABLE public.listing_quota_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own quota ledger" ON public.listing_quota_ledger;
CREATE POLICY "Users view own quota ledger"
  ON public.listing_quota_ledger FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = seller_id);

-- 2. Backfill existing published & deleted-after-publish listings so existing users keep accurate counts
INSERT INTO public.listing_quota_ledger (listing_id, seller_id, consumed_at)
SELECT l.id, l.seller_id, l.created_at
  FROM public.listings l
 WHERE l.status IN ('ACTIVE', 'SOLD')
    OR l.ai_verified = true
    OR (l.status = 'DELETED' AND l.ai_moderation_status = 'APPROVED')
ON CONFLICT (listing_id) DO NOTHING;

-- 3. Trigger to permanently record quota consumption as soon as an ad is published/verified
CREATE OR REPLACE FUNCTION public.record_published_ad_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('ACTIVE', 'SOLD') OR COALESCE(NEW.ai_verified, false) = true THEN
    INSERT INTO public.listing_quota_ledger (listing_id, seller_id, consumed_at)
    VALUES (NEW.id, NEW.seller_id, NEW.created_at)
    ON CONFLICT (listing_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_published_ad_quota() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_record_published_ad_quota ON public.listings;
CREATE TRIGGER trg_record_published_ad_quota
  AFTER INSERT OR UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.record_published_ad_quota();

-- 4. Shared internal counter: counts every consumed published slot in 30d + any in-flight PENDING draft
CREATE OR REPLACE FUNCTION public.count_user_ads_30d(p_seller_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    (SELECT COUNT(*)::integer
       FROM public.listing_quota_ledger q
      WHERE q.seller_id = p_seller_id
        AND q.consumed_at >= now() - interval '30 days')
    +
    (SELECT COUNT(*)::integer
       FROM public.listings l
      WHERE l.seller_id = p_seller_id
        AND l.status = 'PENDING'
        AND l.created_at >= now() - interval '30 days'
        AND NOT EXISTS (
          SELECT 1 FROM public.listing_quota_ledger q WHERE q.listing_id = l.id
        ))
  );
$$;

REVOKE ALL ON FUNCTION public.count_user_ads_30d(uuid) FROM PUBLIC, anon, authenticated;

-- 5. Remove physical DELETE RLS policy on listings (sellers soft-delete via status = 'DELETED' only)
DROP POLICY IF EXISTS "Sellers can delete own listings" ON public.listings;

-- 6. Update quota enforcement trigger with per-user advisory lock (stops concurrent burst & delete-repost)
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
  PERFORM pg_advisory_xact_lock(hashtext('quota:' || NEW.seller_id::text));

  v_used_30d := public.count_user_ads_30d(NEW.seller_id);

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

-- 7. Update get_my_quota() to report locked 30-day quota usage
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

  v_used_30d := public.count_user_ads_30d(v_uid);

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
