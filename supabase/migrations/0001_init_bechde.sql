-- BechDe Production Mobile Database Schema (Supabase PostgreSQL + PostGIS)
-- Run this in Supabase SQL Editor or via `supabase db push`.

-- 1. Extensions
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 2. Profiles (synced 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'BechDe User',
  email text,
  phone text,
  avatar_url text,
  bio text,
  city text NOT NULL DEFAULT 'Indore',
  state text NOT NULL DEFAULT 'Madhya Pradesh',
  is_verified boolean NOT NULL DEFAULT false,
  is_banned boolean NOT NULL DEFAULT false,
  role text NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
  preferred_lang text NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'hi')),
  push_token text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Categories & Dynamic Attribute Schemas
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_hi text NOT NULL,
  slug text NOT NULL UNIQUE,
  icon text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0,
  subcategories jsonb NOT NULL DEFAULT '[]'::jsonb,
  attribute_schema jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Listings with PostGIS geography & Full-Text Search
CREATE TABLE IF NOT EXISTS public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  subcategory text NOT NULL DEFAULT '',
  slug text NOT NULL UNIQUE,
  title text NOT NULL CHECK (char_length(title) >= 3 AND char_length(title) <= 120),
  description text NOT NULL CHECK (char_length(description) >= 10 AND char_length(description) <= 4000),
  price int NOT NULL CHECK (price >= 0 AND price <= 500000000),
  is_negotiable boolean NOT NULL DEFAULT true,
  show_phone boolean NOT NULL DEFAULT false,
  condition text NOT NULL DEFAULT '',
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  images text[] NOT NULL DEFAULT '{}',
  thumbnail_url text,
  state text NOT NULL,
  city text NOT NULL,
  locality text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location extensions.geography(Point, 4326),
  search_vector tsvector,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SOLD', 'PENDING', 'REJECTED', 'DELETED')),
  is_featured boolean NOT NULL DEFAULT false,
  views_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_listings_status_created ON public.listings (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON public.listings (seller_id, status);
CREATE INDEX IF NOT EXISTS idx_listings_category ON public.listings (category_id, status);
CREATE INDEX IF NOT EXISTS idx_listings_city ON public.listings (lower(city), status);
CREATE INDEX IF NOT EXISTS idx_listings_location_gist ON public.listings USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_listings_search_gin ON public.listings USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_listings_title_trgm ON public.listings USING GIN (title extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_listings_attributes_gin ON public.listings USING GIN (attributes);

-- 5. Wishlists
CREATE TABLE IF NOT EXISTS public.wishlists (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

-- 6. Conversations & Messages (Real-Time Buyer-Seller Chat + Offers)
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_message_text text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  buyer_unread int NOT NULL DEFAULT 0,
  seller_unread int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_buyer ON public.conversations (buyer_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_seller ON public.conversations (seller_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'TEXT' CHECK (type IN ('TEXT', 'IMAGE', 'OFFER', 'SYSTEM')),
  content text NOT NULL DEFAULT '',
  image_url text,
  offer_amount int CHECK (offer_amount IS NULL OR offer_amount > 0),
  offer_status text CHECK (offer_status IS NULL OR offer_status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'COUNTERED')),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON public.messages (conversation_id, created_at ASC);

-- 7. Safety: Blocked Users & Reports (Google Play UGC Compliance)
CREATE TABLE IF NOT EXISTS public.blocked_users (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL,
  reported_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Triggers: updated_at, PostGIS point, search_vector, auth user sync
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_listings_updated_at ON public.listings;
CREATE TRIGGER trg_listings_updated_at
  BEFORE UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.sync_listing_derived_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
  NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  NEW.search_vector :=
    setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW.subcategory, '') || ' ' || coalesce(NEW.city, '') || ' ' || coalesce(NEW.locality, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW.description, '') || ' ' || coalesce(NEW.attributes::text, '')), 'C');
  IF NEW.thumbnail_url IS NULL AND array_length(NEW.images, 1) >= 1 THEN
    NEW.thumbnail_url := NEW.images[1];
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_listings_derived ON public.listings;
CREATE TRIGGER trg_listings_derived
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.sync_listing_derived_fields();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, phone, avatar_url)
  VALUES (
    NEW.id,
    coalesce(NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''), split_part(coalesce(NEW.email, 'BechDe User'), '@', 1)),
    NEW.email,
    NEW.phone,
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 9. Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS "Public profiles are readable" ON public.profiles;
CREATE POLICY "Public profiles are readable"
  ON public.profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

-- Categories policies
DROP POLICY IF EXISTS "Categories are publicly readable" ON public.categories;
CREATE POLICY "Categories are publicly readable"
  ON public.categories FOR SELECT
  USING (true);

-- Listings policies
DROP POLICY IF EXISTS "Active listings are publicly readable" ON public.listings;
CREATE POLICY "Active listings are publicly readable"
  ON public.listings FOR SELECT
  USING (
    status = 'ACTIVE'
    OR (select auth.uid()) = seller_id
  );

DROP POLICY IF EXISTS "Authenticated non-banned users can create listings" ON public.listings;
CREATE POLICY "Authenticated non-banned users can create listings"
  ON public.listings FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = seller_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = (select auth.uid()) AND p.is_banned = false
    )
  );

DROP POLICY IF EXISTS "Sellers can update own listings" ON public.listings;
CREATE POLICY "Sellers can update own listings"
  ON public.listings FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = seller_id)
  WITH CHECK ((select auth.uid()) = seller_id);

DROP POLICY IF EXISTS "Sellers can delete own listings" ON public.listings;
CREATE POLICY "Sellers can delete own listings"
  ON public.listings FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = seller_id);

-- Wishlists policies
DROP POLICY IF EXISTS "Users manage own wishlists" ON public.wishlists;
CREATE POLICY "Users manage own wishlists"
  ON public.wishlists FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- Conversations policies
DROP POLICY IF EXISTS "Participants read conversations" ON public.conversations;
CREATE POLICY "Participants read conversations"
  ON public.conversations FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = buyer_id OR (select auth.uid()) = seller_id);

-- Messages policies
DROP POLICY IF EXISTS "Participants read messages" ON public.messages;
CREATE POLICY "Participants read messages"
  ON public.messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id
        AND (c.buyer_id = (select auth.uid()) OR c.seller_id = (select auth.uid()))
    )
  );

-- Blocked users policies
DROP POLICY IF EXISTS "Users manage own blocks" ON public.blocked_users;
CREATE POLICY "Users manage own blocks"
  ON public.blocked_users FOR ALL
  TO authenticated
  USING ((select auth.uid()) = blocker_id)
  WITH CHECK ((select auth.uid()) = blocker_id);

-- Reports policies
DROP POLICY IF EXISTS "Users create own reports" ON public.reports;
CREATE POLICY "Users create own reports"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = reporter_id);

DROP POLICY IF EXISTS "Users read own reports" ON public.reports;
CREATE POLICY "Users read own reports"
  ON public.reports FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = reporter_id);

-- 10. Production RPC Functions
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
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  WITH origin AS (
    SELECT CASE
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
  CROSS JOIN origin o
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
      p_query IS NULL
      OR trim(p_query) = ''
      OR l.search_vector @@ websearch_to_tsquery('english', p_query)
      OR l.title ILIKE '%' || trim(p_query) || '%'
      OR similarity(l.title, trim(p_query)) > 0.18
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

CREATE OR REPLACE FUNCTION public.increment_listing_views(p_listing_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.listings
  SET views_count = views_count + 1
  WHERE id = p_listing_id AND status = 'ACTIVE';
$$;

CREATE OR REPLACE FUNCTION public.get_or_create_conversation(p_listing_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_seller_id uuid;
  v_conv_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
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
  v_conv public.conversations%ROWTYPE;
  v_msg public.messages%ROWTYPE;
  v_preview text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
  IF v_conv.id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found';
  END IF;

  IF v_uid <> v_conv.buyer_id AND v_uid <> v_conv.seller_id THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocked_users
    WHERE (blocker_id = v_conv.buyer_id AND blocked_id = v_conv.seller_id)
       OR (blocker_id = v_conv.seller_id AND blocked_id = v_conv.buyer_id)
  ) THEN
    RAISE EXCEPTION 'Cannot send messages while a user is blocked';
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
    p_type,
    coalesce(trim(p_content), ''),
    p_image_url,
    p_offer_amount,
    CASE WHEN p_type = 'OFFER' THEN 'PENDING' ELSE NULL END
  )
  RETURNING * INTO v_msg;

  v_preview := CASE
    WHEN p_type = 'OFFER' THEN 'Offer: ₹' || coalesce(p_offer_amount::text, '')
    WHEN p_type = 'IMAGE' THEN '📷 Photo'
    ELSE left(coalesce(trim(p_content), ''), 80)
  END;

  UPDATE public.conversations
  SET
    last_message_text = v_preview,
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
  v_msg public.messages%ROWTYPE;
  v_conv public.conversations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_action NOT IN ('ACCEPTED', 'REJECTED') THEN
    RAISE EXCEPTION 'Invalid offer action';
  END IF;

  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id;
  IF v_msg.id IS NULL OR v_msg.type <> 'OFFER' THEN
    RAISE EXCEPTION 'Offer not found';
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = v_msg.conversation_id;
  IF v_uid <> v_conv.buyer_id AND v_uid <> v_conv.seller_id THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  IF v_uid = v_msg.sender_id THEN
    RAISE EXCEPTION 'Cannot accept or reject your own offer';
  END IF;

  UPDATE public.messages
  SET offer_status = p_action
  WHERE id = p_message_id
  RETURNING * INTO v_msg;

  PERFORM public.send_chat_message(
    v_conv.id,
    'SYSTEM',
    CASE
      WHEN p_action = 'ACCEPTED' THEN 'Offer of ₹' || v_msg.offer_amount || ' was accepted!'
      ELSE 'Offer of ₹' || v_msg.offer_amount || ' was declined.'
    END
  );

  RETURN v_msg;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.conversations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
  IF v_conv.id IS NULL THEN
    RETURN;
  END IF;
  IF v_uid <> v_conv.buyer_id AND v_uid <> v_conv.seller_id THEN
    RETURN;
  END IF;

  UPDATE public.messages
  SET is_read = true
  WHERE conversation_id = p_conversation_id AND sender_id <> v_uid AND is_read = false;

  UPDATE public.conversations
  SET
    buyer_unread = CASE WHEN v_uid = buyer_id THEN 0 ELSE buyer_unread END,
    seller_unread = CASE WHEN v_uid = seller_id THEN 0 ELSE seller_unread END
  WHERE id = p_conversation_id;
END;
$$;

-- Google Play Store mandatory In-App Account & Data Deletion RPC
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Cascades handle profiles, listings, wishlists, conversations, messages, blocks, reports
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

-- 11. Realtime Publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 12. Storage Buckets & RLS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('listing-images', 'listing-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public view listing images" ON storage.objects;
CREATE POLICY "Public view listing images"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('listing-images', 'avatars'));

DROP POLICY IF EXISTS "Authenticated users upload own media" ON storage.objects;
CREATE POLICY "Authenticated users upload own media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('listing-images', 'avatars')
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS "Authenticated users update own media" ON storage.objects;
CREATE POLICY "Authenticated users update own media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('listing-images', 'avatars')
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id IN ('listing-images', 'avatars')
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS "Users delete own media" ON storage.objects;
CREATE POLICY "Users delete own media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('listing-images', 'avatars')
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
