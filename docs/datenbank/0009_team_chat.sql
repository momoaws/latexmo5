-- Team-Chat: Nachrichten zwischen allen, die an einem Projekt mitarbeiten.
-- Noch nicht angewendet. Danach hier vermerken: Migration "team_chat".

CREATE TABLE public.project_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid(),
  author_name text NOT NULL DEFAULT '',
  body text NOT NULL,
  edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_messages_body_length CHECK (
    char_length(body) <= 4000 AND char_length(btrim(body)) >= 1
  )
);
CREATE INDEX project_messages_project_idx ON public.project_messages (project_id, created_at DESC);

ALTER TABLE public.project_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_messages FROM anon, authenticated;
-- Author, name and times are set by the database, never by the browser.
GRANT SELECT, DELETE ON public.project_messages TO authenticated;
GRANT INSERT (project_id, body) ON public.project_messages TO authenticated;
GRANT UPDATE (body) ON public.project_messages TO authenticated;
GRANT ALL ON public.project_messages TO service_role;

-- Whoever sees the project may talk, also people who may only read the text.
CREATE POLICY "Project members read messages" ON public.project_messages
  FOR SELECT TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR project_id IN (select public.shared_project_ids())
  );
CREATE POLICY "Project members send messages" ON public.project_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (select auth.uid())
    AND (
      project_id IN (select public.owned_project_ids())
      OR project_id IN (select public.shared_project_ids())
    )
  );
CREATE POLICY "Authors correct their messages" ON public.project_messages
  FOR UPDATE TO authenticated
  USING (
    author_id = (select auth.uid())
    AND (
      project_id IN (select public.owned_project_ids())
      OR project_id IN (select public.shared_project_ids())
    )
  )
  WITH CHECK (author_id = (select auth.uid()));
CREATE POLICY "Authors and owners delete messages" ON public.project_messages
  FOR DELETE TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR (author_id = (select auth.uid()) AND project_id IN (select public.shared_project_ids()))
  );

CREATE FUNCTION public.project_messages_edited()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body THEN
    NEW.edited_at := now();
  END IF;
  RETURN NEW;
END;
$$;
-- Doorbell: browsers fetch the messages themselves (no content is sent).
CREATE FUNCTION public.project_messages_ring()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM realtime.send(
    '{}'::jsonb, 'chat', 'project:' || coalesce(NEW.project_id, OLD.project_id)::text, true
  );
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.project_messages_edited() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.project_messages_ring() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER project_messages_author
  BEFORE INSERT ON public.project_messages
  FOR EACH ROW EXECUTE FUNCTION public.collab_author_name();
CREATE TRIGGER project_messages_edited
  BEFORE UPDATE ON public.project_messages
  FOR EACH ROW EXECUTE FUNCTION public.project_messages_edited();
CREATE TRIGGER project_messages_ring
  AFTER INSERT OR UPDATE OR DELETE ON public.project_messages
  FOR EACH ROW EXECUTE FUNCTION public.project_messages_ring();

-- Deleting an account takes the name off the messages in other people's projects. The rest of the
-- function is unchanged from 0006.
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
  UPDATE public.project_messages SET author_id = v_nobody, author_name = v_name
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
