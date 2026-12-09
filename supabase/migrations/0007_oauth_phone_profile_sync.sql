-- 0007_oauth_phone_profile_sync.sql
-- Ensures Google OAuth (full_name, picture) and Phone/SMS OTP users populate profiles cleanly.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_avatar text;
BEGIN
  v_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
    CASE
      WHEN NEW.email IS NOT NULL AND position('@' IN NEW.email) > 1 THEN split_part(NEW.email, '@', 1)
      WHEN NEW.phone IS NOT NULL AND length(NEW.phone) >= 4 THEN 'BechDe ' || right(NEW.phone, 4)
      ELSE 'BechDe Member'
    END
  );

  v_avatar := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data->>'avatar_url'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'picture'), '')
  );

  INSERT INTO public.profiles (id, name, email, phone, avatar_url)
  VALUES (NEW.id, v_name, NEW.email, NEW.phone, v_avatar)
  ON CONFLICT (id) DO UPDATE
    SET email = COALESCE(public.profiles.email, EXCLUDED.email),
        phone = COALESCE(public.profiles.phone, EXCLUDED.phone),
        avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url);

  RETURN NEW;
END;
$$;
