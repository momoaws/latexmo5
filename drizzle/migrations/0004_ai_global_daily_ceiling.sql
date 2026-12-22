-- Counts one question for the signed-in person and returns how many are left today,
-- -1 when this person's allowance is used up, or -2 when all accounts together reached
-- the day's ceiling (then nothing is counted).
CREATE OR REPLACE FUNCTION public.claim_ai_request()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_day date := (now() AT TIME ZONE 'Europe/Berlin')::date;
  v_limit constant integer := 40;
  v_global_limit constant integer := 300;
  v_used integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  IF (SELECT coalesce(sum(u.requests), 0) FROM public.ai_usage u WHERE u.day = v_day) >= v_global_limit THEN
    RETURN -2;
  END IF;
  INSERT INTO public.ai_usage (user_id, day, requests)
  VALUES (v_user, v_day, 1)
  ON CONFLICT (user_id, day) DO UPDATE
    SET requests = public.ai_usage.requests + 1
    WHERE public.ai_usage.requests < v_limit
  RETURNING requests INTO v_used;
  IF v_used IS NULL THEN
    RETURN -1;
  END IF;
  RETURN v_limit - v_used;
END;
$$;

CREATE INDEX IF NOT EXISTS ai_usage_day_idx ON public.ai_usage (day);

REVOKE EXECUTE ON FUNCTION public.claim_ai_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_ai_request() TO authenticated, service_role;