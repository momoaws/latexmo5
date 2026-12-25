-- Freigabe per Link, Projekt übergeben, Schlagwörter und Archiv auf allen Geräten, Änderungen je
-- Person, Vorschläge nach dem Umbenennen einer Datei.
-- Noch nicht angewendet. Danach hier vermerken: Migration "sharing_and_order".

-- Links --------------------------------------------------------------------------------------
-- Whoever has the link and an account becomes a member with the role of the link. One per role.
CREATE TABLE public.project_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  role text NOT NULL,
  -- 244 random bits. Only the owner can read it.
  token text NOT NULL UNIQUE
    DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_links_role CHECK (role IN ('editor', 'commenter', 'viewer')),
  CONSTRAINT project_links_one_per_role UNIQUE (project_id, role)
);
ALTER TABLE public.project_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_links FROM anon, authenticated;
GRANT SELECT ON public.project_links TO authenticated;
GRANT INSERT (project_id, role) ON public.project_links TO authenticated;
GRANT ALL ON public.project_links TO service_role;
CREATE POLICY "Owners see links" ON public.project_links
  FOR SELECT TO authenticated
  USING (project_id IN (select public.owned_project_ids()));
CREATE POLICY "Owners create links" ON public.project_links
  FOR INSERT TO authenticated
  WITH CHECK (project_id IN (select public.owned_project_ids()));

-- Set for people who came through a link; empty for people the owner named.
ALTER TABLE public.project_shares
  ADD COLUMN link_id uuid REFERENCES public.project_links(id) ON DELETE SET NULL;
CREATE INDEX project_shares_link_idx ON public.project_shares (link_id);

-- A role the owner sets by hand is the owner's word: no link changes it any more.
CREATE FUNCTION public.project_shares_named()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    NEW.link_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.project_shares_named() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER project_shares_named
  BEFORE INSERT OR UPDATE ON public.project_shares
  FOR EACH ROW EXECUTE FUNCTION public.project_shares_named();

-- Whoever only has a link sees no addresses of the others.
CREATE FUNCTION public.invited_project_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.project_id
  FROM public.project_shares s
  JOIN auth.users u ON lower(u.email) = s.email
  WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND s.link_id IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.invited_project_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invited_project_ids() TO authenticated, service_role;
ALTER POLICY "Owners and invited people see invitations" ON public.project_shares
  USING (
    project_id IN (select public.owned_project_ids())
    OR project_id IN (select public.invited_project_ids())
    OR (
      project_id IN (select public.shared_project_ids())
      AND email = lower((select auth.jwt()) ->> 'email')
    )
  );

-- Tells what a link leads to, and with p_join makes the signed-in person a member. Null when the
-- link does not exist (any more).
CREATE FUNCTION public.open_project_link(p_token text, p_join boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_email text;
  v_link public.project_links;
  v_title text;
  v_owner uuid;
BEGIN
  SELECT lower(email) INTO v_email FROM auth.users
    WHERE id = v_user AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  -- The lock lets nobody join while the owner is switching the link off.
  SELECT * INTO v_link FROM public.project_links WHERE token = p_token FOR SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT title, user_id INTO v_title, v_owner FROM public.projects WHERE id = v_link.project_id;
  IF p_join AND v_owner <> v_user THEN
    INSERT INTO public.project_shares AS s (project_id, email, role, invited_by, link_id)
    VALUES (v_link.project_id, v_email, v_link.role, v_owner, v_link.id)
    ON CONFLICT (project_id, email) DO UPDATE SET role = excluded.role, link_id = excluded.link_id
      WHERE s.link_id IS NOT NULL
        AND array_position(ARRAY['viewer', 'commenter', 'editor'], excluded.role)
          > array_position(ARRAY['viewer', 'commenter', 'editor'], s.role);
  END IF;
  RETURN jsonb_build_object(
    'project_id', v_link.project_id,
    'title', v_title,
    'role', v_link.role,
    'owner', (SELECT nullif(btrim(display_name), '') FROM public.profiles WHERE id = v_owner),
    'member', public.project_role(v_link.project_id)
  );
END;
$$;

-- Switches a link off; with p_remove everybody who came through it loses access as well.
CREATE FUNCTION public.revoke_project_link(p_link uuid, p_remove boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.project_links
    WHERE id = p_link AND project_id IN (SELECT public.owned_project_ids()) FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF p_remove THEN
    DELETE FROM public.project_shares WHERE link_id = p_link;
  END IF;
  DELETE FROM public.project_links WHERE id = p_link;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.open_project_link(text, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revoke_project_link(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_project_link(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_project_link(uuid, boolean) TO authenticated;

-- A new owner ------------------------------------------------------------------------------
-- As before nobody changes the owner by hand; only the function below may.
CREATE OR REPLACE FUNCTION public.projects_keep_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     AND current_user IN ('anon', 'authenticated', 'service_role') THEN
    RAISE EXCEPTION 'The owner of a project cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

-- Gives the project to an invited person. Who gave it away stays as an editor.
CREATE FUNCTION public.transfer_project(p_project uuid, p_share uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_email text;
  v_next uuid;
BEGIN
  PERFORM 1 FROM public.projects WHERE id = p_project AND user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not the owner of this project' USING ERRCODE = '42501';
  END IF;
  SELECT lower(email) INTO v_email FROM auth.users
    WHERE id = v_user AND email_confirmed_at IS NOT NULL;
  SELECT u.id INTO v_next
    FROM public.project_shares s
    JOIN auth.users u ON lower(u.email) = s.email
    WHERE s.id = p_share AND s.project_id = p_project AND u.email_confirmed_at IS NOT NULL;
  IF v_next IS NULL OR v_next = v_user OR v_email IS NULL THEN
    RAISE EXCEPTION 'This person has no account yet' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.profiles (id) VALUES (v_next) ON CONFLICT (id) DO NOTHING;
  UPDATE public.projects SET user_id = v_next WHERE id = p_project;
  INSERT INTO public.project_shares (project_id, email, role, invited_by)
    VALUES (p_project, v_email, 'editor', v_next)
    ON CONFLICT (project_id, email) DO UPDATE SET role = 'editor', link_id = NULL;
  -- Last, because this rings: every open browser then asks for its new role.
  DELETE FROM public.project_shares WHERE id = p_share;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.transfer_project(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_project(uuid, uuid) TO authenticated;

-- Tags, archive and trash --------------------------------------------------------------------
-- How a person keeps their own list in order, with projects kept as own templates. Nobody else sees
-- it, also not in shared projects.
CREATE TABLE public.project_shelf (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  tags text[] NOT NULL DEFAULT '{}',
  place text,
  PRIMARY KEY (user_id, project_id),
  CONSTRAINT project_shelf_place CHECK (place IN ('archive', 'trash', 'template')),
  CONSTRAINT project_shelf_size CHECK (cardinality(tags) <= 200 AND pg_column_size(tags) <= 20000)
);
CREATE INDEX project_shelf_project_idx ON public.project_shelf (project_id);
ALTER TABLE public.project_shelf ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_shelf FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_shelf TO authenticated;
GRANT ALL ON public.project_shelf TO service_role;
CREATE POLICY "People keep their own order" ON public.project_shelf
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (
    user_id = (select auth.uid())
    AND (
      project_id IN (select public.owned_project_ids())
      OR project_id IN (select public.shared_project_ids())
    )
  );
-- All tags of a person, also those no project has at the moment.
ALTER TABLE public.profiles
  ADD COLUMN project_tags text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT profiles_project_tags_size
    CHECK (cardinality(project_tags) <= 200 AND pg_column_size(project_tags) <= 20000);

-- Who changed what ---------------------------------------------------------------------------
-- A person's changes of a few minutes: [{file, line, original, replacement}] or [{file, kind}].
CREATE TABLE public.project_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid(),
  author_name text NOT NULL DEFAULT '',
  changes jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_changes_list CHECK (
    jsonb_typeof(changes) = 'array' AND pg_column_size(changes) <= 200000
  )
);
CREATE INDEX project_changes_project_idx ON public.project_changes (project_id, created_at DESC);
ALTER TABLE public.project_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_changes FROM anon, authenticated;
GRANT SELECT ON public.project_changes TO authenticated;
GRANT INSERT (project_id, changes) ON public.project_changes TO authenticated;
GRANT ALL ON public.project_changes TO service_role;
CREATE POLICY "Project members read changes" ON public.project_changes
  FOR SELECT TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR project_id IN (select public.shared_project_ids())
  );
CREATE POLICY "Editors note their changes" ON public.project_changes
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (select auth.uid()) AND project_id IN (select public.editable_project_ids())
  );
-- The newest 500 entries of the last 90 days stay.
CREATE FUNCTION public.project_changes_trim()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.project_changes c
  WHERE c.project_id = NEW.project_id
    AND (
      c.created_at < now() - interval '90 days'
      OR c.id IN (
        SELECT k.id FROM public.project_changes k
        WHERE k.project_id = NEW.project_id
        ORDER BY k.created_at DESC, k.id
        OFFSET 500
      )
    );
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.project_changes_trim() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER project_changes_author
  BEFORE INSERT ON public.project_changes
  FOR EACH ROW EXECUTE FUNCTION public.collab_author_name();
CREATE TRIGGER project_changes_trim
  AFTER INSERT ON public.project_changes
  FOR EACH ROW EXECUTE FUNCTION public.project_changes_trim();

-- Open suggestions follow their file ---------------------------------------------------------
-- p_anchors: {"<id>": <place in the renamed file>}. Suggestions without one only change the name.
CREATE FUNCTION public.move_file_suggestions(
  p_project uuid, p_from text, p_to text, p_anchors jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_project NOT IN (SELECT public.editable_project_ids()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.project_suggestions
    SET file = p_to, anchor = coalesce(p_anchors -> id::text, anchor)
    WHERE project_id = p_project AND file = p_from AND status = 'open';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.move_file_suggestions(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_file_suggestions(uuid, text, text, jsonb) TO authenticated;

-- Deleting an account takes the name off the noted changes in other people's projects. The rest of
-- the function is unchanged from 0009.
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
  UPDATE public.project_changes SET author_id = v_nobody, author_name = v_name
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
