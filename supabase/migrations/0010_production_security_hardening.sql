-- 0010_production_security_hardening.sql
-- Comprehensive security hardening: revokes rls_auto_enable, hides PII columns on profiles,
-- locks immutable listing fields/URLs/counters, prevents chat SYSTEM/replay/flood attacks,
-- stops duplicate UTR replay, escapes search wildcards, and adds abuse rate limits.

-- 1. Revoke public/anon/auth execution on rls_auto_enable helper
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- 2. Column-level PII protection on public.profiles (never expose email, phone, or push_token to REST scraping)
REVOKE SELECT ON public.profiles FROM anon, authenticated;
GRANT SELECT (
  id, name, avatar_url, bio, city, state,
  is_verified, is_banned, role, preferred_lang, created_at, updated_at
) ON public.profiles TO anon, authenticated;

-- Harden profile updates: also lock email & block banned users from editing profiles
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

  IF OLD.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED: Suspended accounts cannot update profile settings.'
      USING ERRCODE = '42501';
  END IF;

  NEW.role := OLD.role;
  NEW.is_verified := OLD.is_verified;
  NEW.is_banned := OLD.is_banned;
  NEW.email := OLD.email;
  RETURN NEW;
END;
$$;

-- Secure RPC for a signed-in user to read their own full profile (including email & phone)
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS TABLE (
  id uuid,
  name text,
  email text,
  phone text,
  avatar_url text,
  bio text,
  city text,
  state text,
  is_verified boolean,
  is_banned boolean,
  role text,
  preferred_lang text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id, p.name, p.email, p.phone, p.avatar_url, p.bio,
    p.city, p.state, p.is_verified, p.is_banned, p.role,
    p.preferred_lang, p.created_at
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

-- Secure RPC that reveals seller phone ONLY on ACTIVE listings where seller opted in (show_phone = true)
CREATE OR REPLACE FUNCTION public.get_listing_seller_phone(p_listing_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.phone
  FROM public.listings l
  JOIN public.profiles p ON p.id = l.seller_id
  WHERE l.id = p_listing_id
    AND l.status = 'ACTIVE'
    AND l.show_phone = true
    AND p.is_banned = false
  LIMIT 1;
$$;

-- 3. Lock immutable listing fields/counters and validate media URLs (prevents quota backdating & XSS/scheme injection)
CREATE OR REPLACE FUNCTION public.guard_listing_integrity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_img text;
  v_is_banned boolean := false;
BEGIN
  IF NEW.images IS NOT NULL THEN
    IF array_length(NEW.images, 1) > 8 THEN
      RAISE EXCEPTION 'INVALID_MEDIA: Maximum 8 photos allowed per listing.';
    END IF;
    FOREACH v_img IN ARRAY NEW.images LOOP
      IF v_img IS NOT NULL AND v_img <> '' AND v_img !~* '^https://' THEN
        RAISE EXCEPTION 'INVALID_MEDIA: Listing images must use HTTPS URLs.';
      END IF;
    END LOOP;
  END IF;

  IF NEW.thumbnail_url IS NOT NULL AND NEW.thumbnail_url <> '' AND NEW.thumbnail_url !~* '^https://' THEN
    RAISE EXCEPTION 'INVALID_MEDIA: Thumbnail must use an HTTPS URL.';
  END IF;

  IF COALESCE(current_setting('role', true), '') = 'service_role'
     OR COALESCE(current_setting('app.allow_listing_sys_update', true), '0') = '1'
     OR COALESCE(current_setting('app.allow_ai_verify', true), '0') = '1'
     OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT p.is_banned INTO v_is_banned FROM public.profiles p WHERE p.id = auth.uid();
    IF COALESCE(v_is_banned, false) THEN
      RAISE EXCEPTION 'ACCOUNT_BANNED: Suspended accounts cannot modify listings.'
        USING ERRCODE = '42501';
    END IF;

    NEW.seller_id := OLD.seller_id;
    NEW.created_at := OLD.created_at;
    NEW.views_count := OLD.views_count;
    NEW.likes_count := OLD.likes_count;
    NEW.contacts_count := OLD.contacts_count;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_listing_integrity ON public.listings;
CREATE TRIGGER trg_guard_listing_integrity
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_listing_integrity();

-- Ensure system counter helpers authorize updates safely via app.allow_listing_sys_update
CREATE OR REPLACE FUNCTION public.increment_listing_views(p_listing_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.allow_listing_sys_update', '1', true);
  UPDATE public.listings
     SET views_count = views_count + 1
   WHERE id = p_listing_id AND status = 'ACTIVE';
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_listing_contacts(p_listing_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.allow_listing_sys_update', '1', true);
  UPDATE public.listings
     SET contacts_count = contacts_count + 1
   WHERE id = p_listing_id AND status = 'ACTIVE';
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_listing_likes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.allow_listing_sys_update', '1', true);
  IF TG_OP = 'INSERT' THEN
    UPDATE public.listings SET likes_count = likes_count + 1 WHERE id = NEW.listing_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.listings SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.listing_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_listing_contacts_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.allow_listing_sys_update', '1', true);
  UPDATE public.listings
     SET contacts_count = contacts_count + 1
   WHERE id = NEW.listing_id;
  RETURN NEW;
END;
$$;

-- 4. Harden Search Query Wildcards & Length Cap
CREATE OR REPLACE FUNCTION public.search_listings(
  p_query text DEFAULT NULL,
  p_category_slug text DEFAULT NULL,
  p_subcategory text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_min_price int DEFAULT NULL,
  p_max_price int DEFAULT NULL,
  p_condition text DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_radius_km double precision DEFAULT NULL,
  p_sort text DEFAULT 'newest',
  p_limit int DEFAULT 20,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  seller_id uuid,
  category_id uuid,
  category_name text,
  category_slug text,
  subcategory text,
  slug text,
  title text,
  description text,
  price int,
  is_negotiable boolean,
  show_phone boolean,
  condition text,
  attributes jsonb,
  images text[],
  thumbnail_url text,
  state text,
  city text,
  locality text,
  latitude double precision,
  longitude double precision,
  status text,
  is_featured boolean,
  views_count int,
  created_at timestamptz,
  seller_name text,
  seller_avatar text,
  seller_verified boolean,
  distance_km double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  WITH params AS (
    SELECT
      left(trim(COALESCE(p_query, '')), 100) AS clean_q,
      replace(replace(replace(left(trim(COALESCE(p_query, '')), 100), '\', '\\'), '%', '\%'), '_', '\_') AS escaped_q,
      CASE
        WHEN p_lat IS NOT NULL AND p_lng IS NOT NULL
        THEN ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography
        ELSE NULL
      END AS pt
  )
  SELECT
    l.id,
    l.seller_id,
    l.category_id,
    c.name AS category_name,
    c.slug AS category_slug,
    l.subcategory,
    l.slug,
    l.title,
    l.description,
    l.price,
    l.is_negotiable,
    l.show_phone,
    l.condition,
    l.attributes,
    l.images,
    l.thumbnail_url,
    l.state,
    l.city,
    l.locality,
    l.latitude,
    l.longitude,
    l.status,
    l.is_featured,
    l.views_count,
    l.created_at,
    p.name AS seller_name,
    p.avatar_url AS seller_avatar,
    p.is_verified AS seller_verified,
    CASE
      WHEN o.pt IS NOT NULL THEN round((ST_Distance(l.location, o.pt) / 1000.0)::numeric, 1)::double precision
      ELSE NULL
    END AS distance_km
  FROM public.listings l
  JOIN public.categories c ON c.id = l.category_id
  JOIN public.profiles p ON p.id = l.seller_id
  CROSS JOIN params o
  WHERE l.status = 'ACTIVE'
    AND p.is_banned = false
    AND (
      auth.uid() IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.blocked_users b
        WHERE b.blocker_id = auth.uid() AND b.blocked_id = l.seller_id
      )
    )
    AND (p_category_slug IS NULL OR p_category_slug = '' OR c.slug = p_category_slug)
    AND (p_subcategory IS NULL OR p_subcategory = '' OR l.subcategory = p_subcategory)
    AND (p_city IS NULL OR p_city = '' OR lower(p_city) = 'all india' OR lower(l.city) = lower(p_city))
    AND (p_min_price IS NULL OR l.price >= p_min_price)
    AND (p_max_price IS NULL OR l.price <= p_max_price)
    AND (p_condition IS NULL OR p_condition = '' OR lower(l.condition) = lower(p_condition))
    AND (
      o.pt IS NULL
      OR p_radius_km IS NULL
      OR p_radius_km <= 0
      OR ST_DWithin(l.location, o.pt, p_radius_km * 1000.0)
    )
    AND (
      o.clean_q = ''
      OR l.search_vector @@ websearch_to_tsquery('english', o.clean_q)
      OR l.title ILIKE '%' || o.escaped_q || '%' ESCAPE '\'
      OR similarity(l.title, o.clean_q) > 0.18
    )
  ORDER BY
    l.is_featured DESC,
    CASE WHEN p_sort = 'price_asc' THEN l.price END ASC NULLS LAST,
    CASE WHEN p_sort = 'price_desc' THEN l.price END DESC NULLS LAST,
    CASE WHEN p_sort = 'nearest' AND o.pt IS NOT NULL THEN ST_Distance(l.location, o.pt) END ASC NULLS LAST,
    l.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 50)
  OFFSET GREATEST(p_offset, 0);
$$;

-- 5. Harden Chat RPCs (ban check, block SYSTEM spoofing, validate URLs & offer bounds, replay lock, rate limit)
CREATE OR REPLACE FUNCTION public.get_or_create_conversation(p_listing_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_banned boolean := false;
  v_seller_id uuid;
  v_conv_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_banned INTO v_is_banned FROM public.profiles WHERE id = v_uid;
  IF COALESCE(v_is_banned, false) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED: Suspended accounts cannot start chats.'
      USING ERRCODE = '42501';
  END IF;

  SELECT seller_id INTO v_seller_id
    FROM public.listings
   WHERE id = p_listing_id AND status IN ('ACTIVE', 'SOLD');

  IF v_seller_id IS NULL THEN
    RAISE EXCEPTION 'Listing not found';
  END IF;

  IF v_seller_id = v_uid THEN
    RAISE EXCEPTION 'Cannot chat on your own listing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocked_users
     WHERE (blocker_id = v_seller_id AND blocked_id = v_uid)
        OR (blocker_id = v_uid AND blocked_id = v_seller_id)
  ) THEN
    RAISE EXCEPTION 'Conversation unavailable due to user block';
  END IF;

  INSERT INTO public.conversations (listing_id, buyer_id, seller_id)
  VALUES (p_listing_id, v_uid, v_seller_id)
  ON CONFLICT (listing_id, buyer_id) DO UPDATE SET listing_id = EXCLUDED.listing_id
  RETURNING id INTO v_conv_id;

  RETURN v_conv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_chat_message(
  p_conversation_id uuid,
  p_type text DEFAULT 'TEXT',
  p_content text DEFAULT '',
  p_image_url text DEFAULT NULL,
  p_offer_amount int DEFAULT NULL
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_banned boolean := false;
  v_conv public.conversations%ROWTYPE;
  v_msg public.messages%ROWTYPE;
  v_type text := upper(btrim(COALESCE(p_type, 'TEXT')));
  v_content text := left(btrim(COALESCE(p_content, '')), 2000);
  v_image text := NULLIF(btrim(COALESCE(p_image_url, '')), '');
  v_recent_count int := 0;
  v_preview text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_banned INTO v_is_banned FROM public.profiles WHERE id = v_uid;
  IF COALESCE(v_is_banned, false) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED: Suspended accounts cannot send messages.'
      USING ERRCODE = '42501';
  END IF;

  IF v_type NOT IN ('TEXT', 'IMAGE', 'OFFER', 'SYSTEM') THEN
    RAISE EXCEPTION 'Invalid message type';
  END IF;

  IF v_type = 'SYSTEM' AND COALESCE(current_setting('app.allow_system_message', true), '0') <> '1' THEN
    RAISE EXCEPTION 'FORBIDDEN_MESSAGE_TYPE: System messages cannot be forged by users.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
  IF v_conv.id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found';
  END IF;

  IF v_uid <> v_conv.buyer_id AND v_uid <> v_conv.seller_id THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocked_users
     WHERE (blocker_id = v_conv.buyer_id AND blocked_id = v_conv.seller_id)
        OR (blocker_id = v_conv.seller_id AND blocked_id = v_conv.buyer_id)
  ) THEN
    RAISE EXCEPTION 'Cannot send messages while a user is blocked';
  END IF;

  IF v_type <> 'SYSTEM' THEN
    SELECT COUNT(*)::int INTO v_recent_count
      FROM public.messages
     WHERE sender_id = v_uid
       AND created_at >= now() - interval '60 seconds';
    IF v_recent_count >= 30 THEN
      RAISE EXCEPTION 'RATE_LIMIT_EXCEEDED: Too many messages sent in a short time. Wait a moment.';
    END IF;
  END IF;

  IF v_type = 'TEXT' AND v_content = '' THEN
    RAISE EXCEPTION 'Message cannot be empty.';
  END IF;

  IF v_type = 'OFFER' THEN
    IF p_offer_amount IS NULL OR p_offer_amount <= 0 OR p_offer_amount > 500000000 THEN
      RAISE EXCEPTION 'Invalid offer amount.';
    END IF;
  END IF;

  IF v_type = 'IMAGE' THEN
    IF v_image IS NULL OR v_image !~* '^https://' THEN
      RAISE EXCEPTION 'Chat images must use valid HTTPS URLs.';
    END IF;
  ELSE
    v_image := NULL;
  END IF;

  INSERT INTO public.messages (
    conversation_id,
    sender_id,
    type,
    content,
    image_url,
    offer_amount,
    offer_status
  )
  VALUES (
    p_conversation_id,
    v_uid,
    v_type,
    v_content,
    v_image,
    CASE WHEN v_type = 'OFFER' THEN p_offer_amount ELSE NULL END,
    CASE WHEN v_type = 'OFFER' THEN 'PENDING' ELSE NULL END
  )
  RETURNING * INTO v_msg;

  v_preview := CASE
    WHEN v_type = 'OFFER' THEN 'Offer: ₹' || p_offer_amount::text
    WHEN v_type = 'IMAGE' THEN '📷 Photo'
    ELSE left(v_content, 80)
  END;

  UPDATE public.conversations
     SET last_message_text = v_preview,
         last_message_at = v_msg.created_at,
         buyer_unread = CASE WHEN v_uid = v_conv.seller_id THEN buyer_unread + 1 ELSE buyer_unread END,
         seller_unread = CASE WHEN v_uid = v_conv.buyer_id THEN seller_unread + 1 ELSE seller_unread END
   WHERE id = p_conversation_id;

  RETURN v_msg;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_offer(
  p_message_id uuid,
  p_action text
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_banned boolean := false;
  v_msg public.messages%ROWTYPE;
  v_conv public.conversations%ROWTYPE;
  v_action text := upper(btrim(COALESCE(p_action, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_banned INTO v_is_banned FROM public.profiles WHERE id = v_uid;
  IF COALESCE(v_is_banned, false) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED: Suspended accounts cannot respond to offers.'
      USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN ('ACCEPTED', 'REJECTED') THEN
    RAISE EXCEPTION 'Invalid offer action';
  END IF;

  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id FOR UPDATE;
  IF v_msg.id IS NULL OR v_msg.type <> 'OFFER' THEN
    RAISE EXCEPTION 'Offer not found';
  END IF;

  IF v_msg.offer_status <> 'PENDING' THEN
    RAISE EXCEPTION 'This offer has already been %.', lower(v_msg.offer_status);
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = v_msg.conversation_id;
  IF v_uid <> v_conv.buyer_id AND v_uid <> v_conv.seller_id THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_uid = v_msg.sender_id THEN
    RAISE EXCEPTION 'Cannot accept or reject your own offer';
  END IF;

  UPDATE public.messages
     SET offer_status = v_action
   WHERE id = p_message_id
  RETURNING * INTO v_msg;

  PERFORM set_config('app.allow_system_message', '1', true);
  PERFORM public.send_chat_message(
    v_conv.id,
    'SYSTEM',
    CASE
      WHEN v_action = 'ACCEPTED' THEN 'Offer of ₹' || v_msg.offer_amount || ' was accepted!'
      ELSE 'Offer of ₹' || v_msg.offer_amount || ' was declined.'
    END
  );

  RETURN v_msg;
END;
$$;

-- 6. Harden UPI Subscription & Duplicate UTR Replay Protection
CREATE OR REPLACE FUNCTION public.submit_upi_subscription(p_utr text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_banned boolean := false;
  v_utr text := btrim(COALESCE(p_utr, ''));
  v_existing uuid;
  v_dup_utr uuid;
  v_new_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_banned INTO v_is_banned FROM public.profiles WHERE id = v_uid;
  IF COALESCE(v_is_banned, false) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED: Suspended accounts cannot submit payments.'
      USING ERRCODE = '42501';
  END IF;

  IF v_utr !~ '^[A-Za-z0-9._-]{8,40}$' THEN
    RAISE EXCEPTION 'Please enter a valid 8-40 character alphanumeric UPI UTR/reference number.';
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

  SELECT id INTO v_dup_utr
    FROM public.subscriptions
   WHERE lower(btrim(COALESCE(payment_ref, ''))) = lower(v_utr)
     AND status IN ('PENDING_PAYMENT', 'ACTIVE')
   LIMIT 1;

  IF v_dup_utr IS NOT NULL THEN
    RAISE EXCEPTION 'DUPLICATE_UTR: This UPI reference number has already been submitted.';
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

-- 7. Block banned users & spam flooding on reports
DROP POLICY IF EXISTS "Users create own reports" ON public.reports;
CREATE POLICY "Users create own reports"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = reporter_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.is_banned = false
    )
  );

CREATE OR REPLACE FUNCTION public.guard_report_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_recent int := 0;
BEGIN
  SELECT COUNT(*)::int INTO v_recent
    FROM public.reports
   WHERE reporter_id = NEW.reporter_id
     AND created_at >= now() - interval '24 hours';

  IF v_recent >= 10 THEN
    RAISE EXCEPTION 'RATE_LIMIT_EXCEEDED: Daily safety report limit reached.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_report_rate_limit ON public.reports;
CREATE TRIGGER trg_guard_report_rate_limit
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_report_rate_limit();

-- 8. Explicit Function Permissions
REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

REVOKE ALL ON FUNCTION public.get_listing_seller_phone(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_listing_seller_phone(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.search_listings(
  text, text, text, text, int, int, text, double precision, double precision, double precision, text, int, int
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_listings(
  text, text, text, text, int, int, text, double precision, double precision, double precision, text, int, int
) TO anon, authenticated;
