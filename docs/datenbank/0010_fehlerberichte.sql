-- Fehlerberichte: wo im Programm ein Fehler auftrat, ohne Person und ohne Text aus der Arbeit.
-- Noch nicht angewendet. Danach hier vermerken: Migration "error_reports".

-- Equal errors of a day share one row. No account, no address, no message of the error.
CREATE TABLE public.error_reports (
  day date NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  reason text NOT NULL,
  place text NOT NULL,
  page text NOT NULL,
  browser text NOT NULL,
  reports integer NOT NULL DEFAULT 1,
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, id)
);
ALTER TABLE public.error_reports ENABLE ROW LEVEL SECURITY;
-- Nobody reads or writes it from a browser; the owner reads it in the Supabase dashboard.
REVOKE ALL ON public.error_reports FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.error_reports TO service_role;

-- Takes one report, also from visitors without an account. With null it only answers that reports
-- are accepted. Anybody can call it, so it accepts nothing but the shapes that
-- src/services/error-report.ts builds, and at most 300 different errors a day.
CREATE FUNCTION public.report_error(p_report jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'Europe/Berlin')::date;
  v_name text := p_report ->> 'name';
  v_reason text := p_report ->> 'reason';
  v_page text := p_report ->> 'page';
  v_browser text := p_report ->> 'browser';
  v_place text;
  v_id text;
BEGIN
  IF p_report IS NULL OR jsonb_typeof(p_report) = 'null' THEN
    RETURN true;
  END IF;
  IF pg_column_size(p_report) > 4000 OR jsonb_typeof(p_report -> 'frames') IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;
  SELECT coalesce(string_agg(f.value, E'\n' ORDER BY f.ordinality), '') INTO v_place
    FROM jsonb_array_elements_text(p_report -> 'frames') WITH ORDINALITY AS f(value, ordinality);
  IF NOT coalesce(
    v_name ~ '^[A-Z][A-Za-z]{2,30}$'
    AND v_reason ~ '^[A-Za-z ]{0,40}$'
    AND v_page ~ '^(other|/[a-z-]{0,20})$'
    AND v_browser ~ '^[A-Za-z]{2,10}( [0-9]{1,3})?, [A-Za-z]{2,10}$'
    AND v_place ~ '^([A-Za-z0-9_.~-]{1,80}\.m?js:[0-9]{1,7}:[0-9]{1,7}(\n|$)){0,8}$',
    false
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.error_reports WHERE day < v_day - 90;
  v_id := md5(concat_ws('|', v_name, v_reason, v_place, v_page, v_browser));
  UPDATE public.error_reports SET reports = least(reports + 1, 1000000), last_at = now()
    WHERE day = v_day AND id = v_id;
  IF FOUND THEN
    RETURN true;
  END IF;
  -- One at a time, so reports arriving together cannot pass the limit together.
  PERFORM pg_advisory_xact_lock(hashtext('error_reports'));
  IF (SELECT count(*) FROM public.error_reports WHERE day = v_day) >= 300 THEN
    RETURN false;
  END IF;
  INSERT INTO public.error_reports AS e (day, id, name, reason, place, page, browser)
    VALUES (v_day, v_id, v_name, v_reason, v_place, v_page, v_browser)
    ON CONFLICT (day, id) DO UPDATE SET reports = least(e.reports + 1, 1000000), last_at = now();
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.report_error(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_error(jsonb) TO anon, authenticated, service_role;
