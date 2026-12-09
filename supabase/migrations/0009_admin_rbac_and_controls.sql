-- 0009_admin_rbac_and_controls.sql
-- Hardens profile role/ban columns against client privilege escalation and adds
-- admin-only RBAC RPCs for managing ads, UPI ₹59 subscriptions, user reports, and accounts.

-- 1. Prevent regular users from escalating their own role, verification, or ban status via REST updates
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('role', true), '') = 'service_role'
     OR COALESCE(current_setting('app.allow_admin_profile_update', true), '0') = '1'
     OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  NEW.role := OLD.role;
  NEW.is_verified := OLD.is_verified;
  NEW.is_banned := OLD.is_banned;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- 2. Internal admin assertion helper
CREATE OR REPLACE FUNCTION public.require_admin()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ok boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.profiles p
     WHERE p.id = v_uid
       AND p.role = 'ADMIN'
       AND p.is_banned = false
  ) INTO v_ok;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED: Administrator access required.'
      USING ERRCODE = '42501';
  END IF;

  RETURN v_uid;
END;
$$;

-- 3. Admin Dashboard Overview & Action Queues
CREATE OR REPLACE FUNCTION public.admin_get_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_metrics jsonb;
  v_listings jsonb;
  v_subscriptions jsonb;
  v_reports jsonb;
  v_users jsonb;
BEGIN
  PERFORM public.require_admin();

  SELECT jsonb_build_object(
    'total_users', (SELECT COUNT(*)::int FROM public.profiles),
    'verified_users', (SELECT COUNT(*)::int FROM public.profiles WHERE is_verified = true),
    'banned_users', (SELECT COUNT(*)::int FROM public.profiles WHERE is_banned = true),
    'active_listings', (SELECT COUNT(*)::int FROM public.listings WHERE status = 'ACTIVE'),
    'pending_listings', (SELECT COUNT(*)::int FROM public.listings WHERE status = 'PENDING'),
    'rejected_listings', (SELECT COUNT(*)::int FROM public.listings WHERE status = 'REJECTED'),
    'pending_subscriptions', (SELECT COUNT(*)::int FROM public.subscriptions WHERE status = 'PENDING_PAYMENT'),
    'active_subscriptions', (SELECT COUNT(*)::int FROM public.subscriptions WHERE status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > now())),
    'open_reports', (SELECT COUNT(*)::int FROM public.reports WHERE status = 'OPEN')
  ) INTO v_metrics;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_listings
    FROM (
      SELECT jsonb_build_object(
        'id', l.id,
        'title', l.title,
        'price', l.price,
        'city', l.city,
        'subcategory', l.subcategory,
        'status', l.status,
        'is_featured', l.is_featured,
        'ai_verified', l.ai_verified,
        'ai_moderation_status', l.ai_moderation_status,
        'ai_moderation_reason', l.ai_moderation_reason,
        'ai_provider', l.ai_provider,
        'thumbnail_url', l.thumbnail_url,
        'seller_id', l.seller_id,
        'seller_name', COALESCE(p.name, 'Member'),
        'created_at', l.created_at
      ) AS item
      FROM public.listings l
      LEFT JOIN public.profiles p ON p.id = l.seller_id
      WHERE l.status <> 'DELETED'
      ORDER BY
        CASE l.status
          WHEN 'PENDING' THEN 0
          WHEN 'REJECTED' THEN 1
          WHEN 'ACTIVE' THEN 2
          ELSE 3
        END,
        l.created_at DESC
      LIMIT 40
    ) q;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_subscriptions
    FROM (
      SELECT jsonb_build_object(
        'id', s.id,
        'user_id', s.user_id,
        'user_name', COALESCE(p.name, 'Member'),
        'user_email', u.email,
        'user_phone', p.phone,
        'plan_name', s.plan_name,
        'price_inr', s.price_inr,
        'status', s.status,
        'payment_method', s.payment_method,
        'payment_ref', s.payment_ref,
        'starts_at', s.starts_at,
        'expires_at', s.expires_at,
        'created_at', s.created_at
      ) AS item
      FROM public.subscriptions s
      LEFT JOIN public.profiles p ON p.id = s.user_id
      LEFT JOIN auth.users u ON u.id = s.user_id
      ORDER BY
        CASE s.status
          WHEN 'PENDING_PAYMENT' THEN 0
          WHEN 'ACTIVE' THEN 1
          ELSE 2
        END,
        s.created_at DESC
      LIMIT 30
    ) q;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_reports
    FROM (
      SELECT jsonb_build_object(
        'id', r.id,
        'reason', r.reason,
        'details', r.details,
        'status', r.status,
        'listing_id', r.listing_id,
        'listing_title', l.title,
        'reported_user_id', r.reported_user_id,
        'reported_user_name', ru.name,
        'reporter_name', COALESCE(rep.name, 'User'),
        'created_at', r.created_at
      ) AS item
      FROM public.reports r
      LEFT JOIN public.listings l ON l.id = r.listing_id
      LEFT JOIN public.profiles ru ON ru.id = r.reported_user_id
      LEFT JOIN public.profiles rep ON rep.id = r.reporter_id
      ORDER BY
        CASE r.status WHEN 'OPEN' THEN 0 ELSE 1 END,
        r.created_at DESC
      LIMIT 30
    ) q;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_users
    FROM (
      SELECT jsonb_build_object(
        'id', p.id,
        'name', COALESCE(p.name, 'Member'),
        'email', u.email,
        'phone', p.phone,
        'city', p.city,
        'role', p.role,
        'is_verified', p.is_verified,
        'is_banned', p.is_banned,
        'listing_count', (
          SELECT COUNT(*)::int FROM public.listings l
          WHERE l.seller_id = p.id AND l.status <> 'DELETED'
        ),
        'created_at', p.created_at
      ) AS item
      FROM public.profiles p
      LEFT JOIN auth.users u ON u.id = p.id
      ORDER BY
        CASE p.role WHEN 'ADMIN' THEN 0 ELSE 1 END,
        p.created_at DESC
      LIMIT 50
    ) q;

  RETURN jsonb_build_object(
    'metrics', v_metrics,
    'listings', v_listings,
    'subscriptions', v_subscriptions,
    'reports', v_reports,
    'users', v_users
  );
END;
$$;

-- 4. Admin Moderation Override for Listings
CREATE OR REPLACE FUNCTION public.admin_review_listing(
  p_listing_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text := upper(btrim(COALESCE(p_action, '')));
  v_current record;
BEGIN
  PERFORM public.require_admin();

  SELECT id, status, is_featured
    INTO v_current
    FROM public.listings
   WHERE id = p_listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing not found.';
  END IF;

  PERFORM set_config('app.allow_ai_verify', '1', true);
  PERFORM set_config('app.allow_feature_update', '1', true);

  IF v_action = 'APPROVE' THEN
    UPDATE public.listings
       SET status = 'ACTIVE',
           ai_verified = true,
           ai_moderation_status = 'APPROVED',
           ai_moderation_reason = NULL,
           ai_provider = 'admin-override',
           ai_checked_at = now()
     WHERE id = p_listing_id;
  ELSIF v_action = 'REJECT' THEN
    UPDATE public.listings
       SET status = 'REJECTED',
           ai_verified = false,
           ai_moderation_status = 'REJECTED',
           ai_moderation_reason = COALESCE(NULLIF(btrim(p_reason), ''), 'Rejected by BechDe Admin moderation.'),
           ai_provider = 'admin-override',
           ai_checked_at = now()
     WHERE id = p_listing_id;
  ELSIF v_action = 'TOGGLE_FEATURE' THEN
    UPDATE public.listings
       SET is_featured = NOT v_current.is_featured
     WHERE id = p_listing_id;
  ELSIF v_action = 'DELETE' THEN
    UPDATE public.listings
       SET status = 'DELETED'
     WHERE id = p_listing_id;
  ELSE
    RAISE EXCEPTION 'Unsupported admin listing action: %', v_action;
  END IF;

  RETURN jsonb_build_object('ok', true, 'listing_id', p_listing_id, 'action', v_action);
END;
$$;

-- 5. Admin UPI Subscription Approval / Rejection
CREATE OR REPLACE FUNCTION public.admin_review_subscription(
  p_subscription_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text := upper(btrim(COALESCE(p_action, '')));
BEGIN
  PERFORM public.require_admin();

  IF NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE id = p_subscription_id) THEN
    RAISE EXCEPTION 'Subscription record not found.';
  END IF;

  IF v_action = 'APPROVE' THEN
    UPDATE public.subscriptions
       SET status = 'ACTIVE',
           starts_at = COALESCE(starts_at, now()),
           expires_at = now() + interval '30 days'
     WHERE id = p_subscription_id;
  ELSIF v_action = 'REJECT' THEN
    UPDATE public.subscriptions
       SET status = 'REJECTED'
     WHERE id = p_subscription_id;
  ELSE
    RAISE EXCEPTION 'Unsupported admin subscription action: %', v_action;
  END IF;

  RETURN jsonb_build_object('ok', true, 'subscription_id', p_subscription_id, 'action', v_action);
END;
$$;

-- 6. Admin User Account Controls (Verify / Ban / Role)
CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_target_user_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid;
  v_action text := upper(btrim(COALESCE(p_action, '')));
BEGIN
  v_admin_id := public.require_admin();

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  IF p_target_user_id = v_admin_id AND v_action IN ('BAN', 'DEMOTE_USER') THEN
    RAISE EXCEPTION 'You cannot ban or demote your own admin account.';
  END IF;

  PERFORM set_config('app.allow_admin_profile_update', '1', true);

  IF v_action = 'VERIFY' THEN
    UPDATE public.profiles SET is_verified = true WHERE id = p_target_user_id;
  ELSIF v_action = 'UNVERIFY' THEN
    UPDATE public.profiles SET is_verified = false WHERE id = p_target_user_id;
  ELSIF v_action = 'BAN' THEN
    UPDATE public.profiles SET is_banned = true WHERE id = p_target_user_id;
  ELSIF v_action = 'UNBAN' THEN
    UPDATE public.profiles SET is_banned = false WHERE id = p_target_user_id;
  ELSIF v_action = 'PROMOTE_ADMIN' THEN
    UPDATE public.profiles SET role = 'ADMIN', is_verified = true WHERE id = p_target_user_id;
  ELSIF v_action = 'DEMOTE_USER' THEN
    UPDATE public.profiles SET role = 'USER' WHERE id = p_target_user_id;
  ELSE
    RAISE EXCEPTION 'Unsupported admin user action: %', v_action;
  END IF;

  RETURN jsonb_build_object('ok', true, 'user_id', p_target_user_id, 'action', v_action);
END;
$$;

-- 7. Admin Safety Report Resolution
CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id uuid,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text := upper(btrim(COALESCE(p_status, '')));
BEGIN
  PERFORM public.require_admin();

  IF v_status NOT IN ('OPEN', 'RESOLVED', 'DISMISSED') THEN
    RAISE EXCEPTION 'Unsupported report status: %', v_status;
  END IF;

  UPDATE public.reports
     SET status = v_status
   WHERE id = p_report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found.';
  END IF;

  RETURN jsonb_build_object('ok', true, 'report_id', p_report_id, 'status', v_status);
END;
$$;

-- 8. Explicit Function Permissions
REVOKE ALL ON FUNCTION public.require_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.require_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_review_listing(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_listing(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_review_subscription(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_subscription(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_user(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_user(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_resolve_report(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text) TO authenticated;
