-- Kontolöschung durch die Person selbst.
-- Angewendet im Supabase-Projekt der App als Migration "delete_own_account".

-- Contributions to other people's projects stay there without a name. The two triggers below let
-- a database function remove the author; signed-in users still cannot (current_user is their role).
CREATE OR REPLACE FUNCTION public.project_comments_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.project_comments p
      WHERE p.id = NEW.parent_id AND p.project_id = NEW.project_id AND p.parent_id IS NULL
    ) THEN
      RAISE EXCEPTION 'A reply must answer a comment of the same project';
    END IF;
    RETURN NEW;
  END IF;
  -- After writing, only "resolved" may change.
  IF NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR ((NEW.author_id IS DISTINCT FROM OLD.author_id
          OR NEW.author_name IS DISTINCT FROM OLD.author_name)
         AND current_user IN ('anon', 'authenticated'))
     OR NEW.file IS DISTINCT FROM OLD.file
     OR NEW.line IS DISTINCT FROM OLD.line
     OR NEW.quote IS DISTINCT FROM OLD.quote
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only the resolved state of a comment can be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_suggestions_decide()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = OLD.status AND current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF OLD.status <> 'open' OR NEW.status = 'open' THEN
    RAISE EXCEPTION 'This suggestion was already decided';
  END IF;
  NEW.decided_by := auth.uid();
  NEW.decided_at := now();
  RETURN NEW;
END;
$$;

-- Deletes the account of whoever calls it. The app asks for the password right before, and the
-- sign-in time inside the token proves it, so a browser left open is not enough.
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_email text;
  v_nobody constant uuid := '00000000-0000-0000-0000-000000000000';
  v_name constant text := 'Gelöschtes Konto';
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) AS a
    WHERE a ->> 'method' = 'password'
      AND (a ->> 'timestamp')::bigint > extract(epoch FROM now()) - 600
  ) THEN
    RAISE EXCEPTION 'Password needed' USING ERRCODE = '42501', HINT = 'reauthenticate';
  END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN; -- already deleted, for example from a second window
  END IF;

  -- Invitations are matched by address, so nothing else would remove them.
  DELETE FROM public.project_shares WHERE email = v_email;
  DELETE FROM public.invite_emails WHERE email = v_email;

  UPDATE public.project_comments SET author_id = v_nobody, author_name = v_name
    WHERE author_id = v_user
      AND project_id NOT IN (SELECT id FROM public.projects WHERE user_id = v_user);
  UPDATE public.project_suggestions SET author_id = v_nobody, author_name = v_name
    WHERE author_id = v_user
      AND project_id NOT IN (SELECT id FROM public.projects WHERE user_id = v_user);
  UPDATE public.project_suggestions SET decided_by = v_nobody
    WHERE decided_by = v_user
      AND project_id NOT IN (SELECT id FROM public.projects WHERE user_id = v_user);
  UPDATE public.project_versions SET created_by = v_nobody, author_name = v_name
    WHERE created_by = v_user
      AND project_id NOT IN (SELECT id FROM public.projects WHERE user_id = v_user);
  UPDATE public.project_updates SET author_id = v_nobody
    WHERE author_id = v_user
      AND project_id NOT IN (SELECT id FROM public.projects WHERE user_id = v_user);

  -- Takes the profile, own projects with everything in them, sessions and sent invitations along.
  DELETE FROM auth.users WHERE id = v_user;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
