-- 0008_vault_secret_helper.sql
-- Documents the service_role-only helper used by Edge Functions to read Vault secrets.

CREATE OR REPLACE FUNCTION public.internal_read_ai_key(p_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = vault, public
AS $$
BEGIN
  IF COALESCE(current_setting('role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  RETURN (
    SELECT decrypted_secret
      FROM vault.decrypted_secrets
     WHERE name = p_name
     ORDER BY created_at DESC
     LIMIT 1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_read_ai_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.internal_read_ai_key(text) TO service_role;
