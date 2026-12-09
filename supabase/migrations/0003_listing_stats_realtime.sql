-- Add real-time likes_count and contacts_count stats to listings + triggers + realtime publication

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS likes_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS contacts_count int NOT NULL DEFAULT 0;

-- Backfill existing counts accurately
UPDATE public.listings l
SET
  likes_count = COALESCE((SELECT count(*)::int FROM public.wishlists w WHERE w.listing_id = l.id), 0),
  contacts_count = COALESCE((SELECT count(*)::int FROM public.conversations c WHERE c.listing_id = l.id), 0);

-- Keep likes_count in sync automatically when users save/unsave wishlists
CREATE OR REPLACE FUNCTION public.sync_listing_likes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.listings
    SET likes_count = likes_count + 1
    WHERE id = NEW.listing_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.listings
    SET likes_count = GREATEST(likes_count - 1, 0)
    WHERE id = OLD.listing_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_listing_likes_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_wishlists_sync_likes ON public.wishlists;
CREATE TRIGGER trg_wishlists_sync_likes
  AFTER INSERT OR DELETE ON public.wishlists
  FOR EACH ROW EXECUTE FUNCTION public.sync_listing_likes_count();

-- Keep contacts_count in sync automatically when a buyer opens a chat conversation
CREATE OR REPLACE FUNCTION public.sync_listing_contacts_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.listings
  SET contacts_count = contacts_count + 1
  WHERE id = NEW.listing_id;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_listing_contacts_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_conversations_sync_contacts ON public.conversations;
CREATE TRIGGER trg_conversations_sync_contacts
  AFTER INSERT ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.sync_listing_contacts_count();

-- Optional RPC when a buyer taps Call on an ad with show_phone=true
CREATE OR REPLACE FUNCTION public.increment_listing_contacts(p_listing_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.listings
  SET contacts_count = contacts_count + 1
  WHERE id = p_listing_id AND status = 'ACTIVE';
$$;

-- Enable Supabase Realtime for listings so My Ads stats update live
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.listings;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
