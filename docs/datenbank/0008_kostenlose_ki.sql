-- Kostenlose KI-Anfragen: Tagesgrenze je Person und für alle zusammen.
-- Angewendet im Supabase-Projekt der App als Migration "free_ai".

-- How many free requests a person made on a day. No content, and gone after 40 days.
CREATE TABLE public.free_ai_use (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  day date NOT NULL,
  requests integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX free_ai_use_day_idx ON public.free_ai_use (day);
ALTER TABLE public.free_ai_use ENABLE ROW LEVEL SECURITY;
-- Only the Edge Function "free-ai" gets here; browsers have no access at all.
REVOKE ALL ON public.free_ai_use FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.free_ai_use TO service_role;

-- Counts one request unless a limit is reached; with p_count false it only looks. Returns
-- {"state", "left", "day"}; the state is "ok", or which limit is reached: "person" or "everyone".
CREATE FUNCTION public.claim_free_ai(p_user uuid, p_person integer, p_everyone integer, p_count boolean)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'Europe/Berlin')::date;
  v_used integer;
  v_all integer;
  v_state text := 'ok';
BEGIN
  IF p_count THEN
    -- One claim at a time, so requests arriving together cannot pass a limit together.
    PERFORM pg_advisory_xact_lock(hashtext('free_ai'));
  END IF;
  SELECT coalesce(sum(requests) FILTER (WHERE user_id = p_user), 0), coalesce(sum(requests), 0)
    INTO v_used, v_all FROM public.free_ai_use WHERE day = v_day;
  IF v_used >= p_person THEN v_state := 'person';
  ELSIF v_all >= p_everyone THEN v_state := 'everyone';
  ELSIF p_count THEN
    INSERT INTO public.free_ai_use AS u (user_id, day, requests) VALUES (p_user, v_day, 1)
      ON CONFLICT (user_id, day) DO UPDATE SET requests = u.requests + 1;
    DELETE FROM public.free_ai_use WHERE day < v_day - 40;
    v_used := v_used + 1;
  END IF;
  RETURN jsonb_build_object('state', v_state, 'left', greatest(p_person - v_used, 0), 'day', v_day);
END;
$$;

-- Gives a request back that the provider never answered.
CREATE FUNCTION public.refund_free_ai(p_user uuid, p_day date)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.free_ai_use SET requests = greatest(requests - 1, 0)
    WHERE user_id = p_user AND day = p_day;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_free_ai(uuid, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refund_free_ai(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_free_ai(uuid, integer, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_free_ai(uuid, date) TO service_role;
