-- Zwei-Faktor-Anmeldung durchsetzen und Kontolöschung ohne Passwort (Google, GitHub).
-- Noch nicht angewendet. Danach hier vermerken: Migration "second_factor".

-- True unless the caller switched on a second factor and has not entered its code in this session.
-- The app asks for this function once to learn whether it may offer the second factor at all.
CREATE FUNCTION public.second_factor_done()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' OR NOT EXISTS (
    SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified'
  );
$$;
REVOKE EXECUTE ON FUNCTION public.second_factor_done() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.second_factor_done() TO anon, authenticated, service_role;

-- Runs before every request to tables and functions, so new ones are covered too. It fails loudly
-- on purpose: an empty answer would look to the app as if the projects had been deleted.
CREATE FUNCTION public.check_request()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF NOT public.second_factor_done() THEN
    RAISE EXCEPTION 'Second factor needed' USING ERRCODE = '42501', HINT = 'second_factor';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_request() TO anon, authenticated, service_role;

-- There is room for one such function only; never replace somebody else's.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_db_role_setting s, unnest(s.setconfig) AS c
    WHERE s.setrole = 'authenticator'::regrole AND c LIKE 'pgrst.db\_pre\_request=_%'
  ) THEN
    RAISE EXCEPTION 'A pre-request function is already set';
  END IF;
END;
$$;
ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.check_request';

-- The file storage and the live channel do not run the function above.
CREATE POLICY "Images need the second factor" ON storage.objects
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.second_factor_done()))
  WITH CHECK ((SELECT public.second_factor_done()));
CREATE POLICY "Live channel needs the second factor" ON realtime.messages
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.second_factor_done()))
  WITH CHECK ((SELECT public.second_factor_done()));

-- True when the caller proved within the last ten minutes who they are: with the password, or by
-- signing in again with Google or GitHub. A code or a passkey alone is not enough, because both
-- can be set up in a browser somebody left open.
CREATE FUNCTION public.signed_in_recently()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) AS a
    WHERE a ->> 'method' IN ('password', 'oauth')
      AND (a ->> 'timestamp')::bigint > extract(epoch FROM now()) - 600
  );
$$;
REVOKE EXECUTE ON FUNCTION public.signed_in_recently() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signed_in_recently() TO authenticated;

-- Changes only the check inside delete_my_account, whatever else was added to it since 0006.
DO $$
DECLARE
  v_old text := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  v_new text := regexp_replace(
    v_old,
    'IF NOT EXISTS \(\s*SELECT 1 FROM jsonb_array_elements.*?\) THEN\s*RAISE EXCEPTION ''Password needed''',
    'IF NOT public.signed_in_recently() THEN
    RAISE EXCEPTION ''Password needed'''
  );
BEGIN
  IF v_new = v_old THEN
    RAISE EXCEPTION 'delete_my_account looks different than expected';
  END IF;
  EXECUTE v_new;
END;
$$;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
