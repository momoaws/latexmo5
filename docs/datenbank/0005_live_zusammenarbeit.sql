-- Live-Tippen, Rollen, Änderungsvorschläge und Einladungs-E-Mails.
-- Angewendet im Supabase-Projekt der App als Migration "live_collaboration".

-- Roles --------------------------------------------------------------------------------------
ALTER TABLE public.project_shares
  ADD COLUMN role text NOT NULL DEFAULT 'editor',
  ADD CONSTRAINT project_shares_role CHECK (role IN ('editor', 'commenter', 'viewer'));

REVOKE UPDATE ON public.project_shares FROM anon, authenticated;
GRANT UPDATE (role) ON public.project_shares TO authenticated;
CREATE POLICY "Owners change roles" ON public.project_shares
  FOR UPDATE TO authenticated
  USING (project_id IN (select public.owned_project_ids()))
  WITH CHECK (project_id IN (select public.owned_project_ids()));

-- What the signed-in user may do in a project: owner, editor, commenter, viewer or null.
CREATE FUNCTION public.project_role(p_project uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.projects p WHERE p.id = p_project AND p.user_id = auth.uid())
      THEN 'owner'
    ELSE (
      SELECT s.role
      FROM public.project_shares s
      JOIN auth.users u ON lower(u.email) = s.email
      WHERE s.project_id = p_project AND u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
    )
  END;
$$;

CREATE FUNCTION public.editable_project_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id FROM public.projects p WHERE p.user_id = auth.uid()
  UNION
  SELECT s.project_id
  FROM public.project_shares s
  JOIN auth.users u ON lower(u.email) = s.email
  WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND s.role = 'editor';
$$;

CREATE FUNCTION public.commentable_project_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id FROM public.projects p WHERE p.user_id = auth.uid()
  UNION
  SELECT s.project_id
  FROM public.project_shares s
  JOIN auth.users u ON lower(u.email) = s.email
  WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND s.role IN ('editor', 'commenter');
$$;

REVOKE EXECUTE ON FUNCTION public.project_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.editable_project_ids() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.commentable_project_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_role(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.editable_project_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.commentable_project_ids() TO authenticated, service_role;

ALTER POLICY "Users update their own projects" ON public.projects
  USING (id IN (select public.editable_project_ids()))
  WITH CHECK (id IN (select public.editable_project_ids()));

ALTER POLICY "Project members write comments" ON public.project_comments
  WITH CHECK (
    author_id = (select auth.uid()) AND project_id IN (select public.commentable_project_ids())
  );
-- Editors resolve any comment, commenters only their own.
ALTER POLICY "Project members resolve comments" ON public.project_comments
  USING (
    project_id IN (select public.editable_project_ids())
    OR (author_id = (select auth.uid()) AND project_id IN (select public.commentable_project_ids()))
  )
  WITH CHECK (
    project_id IN (select public.editable_project_ids())
    OR (author_id = (select auth.uid()) AND project_id IN (select public.commentable_project_ids()))
  );
ALTER POLICY "Project members save versions" ON public.project_versions
  WITH CHECK (
    created_by = (select auth.uid()) AND project_id IN (select public.editable_project_ids())
  );

-- Tells open browsers that somebody's access changed; each one then asks for its own role.
CREATE FUNCTION public.project_shares_ring()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM realtime.send('{}'::jsonb, 'access', 'project:' || OLD.project_id::text, true);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.project_shares_ring() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER project_shares_ring
  AFTER UPDATE OR DELETE ON public.project_shares
  FOR EACH ROW EXECUTE FUNCTION public.project_shares_ring();

-- Live document ------------------------------------------------------------------------------
-- The text files of a project as one Yjs document: a snapshot plus the changes since then.
-- `seq` numbers the changes of a project without gaps, in the order they become visible.
CREATE TABLE public.project_docs (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  state text NOT NULL,
  state_seq bigint NOT NULL DEFAULT 0,
  seq bigint NOT NULL DEFAULT 0
);
CREATE TABLE public.project_updates (
  project_id uuid NOT NULL REFERENCES public.project_docs(project_id) ON DELETE CASCADE,
  seq bigint NOT NULL,
  data text NOT NULL,
  author_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, seq)
);
ALTER TABLE public.project_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_docs, public.project_updates FROM anon, authenticated;
GRANT SELECT ON public.project_docs, public.project_updates TO authenticated;
GRANT ALL ON public.project_docs, public.project_updates TO service_role;

CREATE POLICY "Project members read the live document" ON public.project_docs
  FOR SELECT TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR project_id IN (select public.shared_project_ids())
  );
CREATE POLICY "Project members read live changes" ON public.project_updates
  FOR SELECT TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR project_id IN (select public.shared_project_ids())
  );

-- Starts the live document once; whoever comes second keeps the first one.
CREATE FUNCTION public.seed_project_doc(p_project uuid, p_state text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_project NOT IN (SELECT public.editable_project_ids()) THEN
    RAISE EXCEPTION 'Not allowed to edit this project' USING ERRCODE = '42501';
  END IF;
  IF p_state IS NULL OR length(p_state) > 20000000 THEN
    RAISE EXCEPTION 'Invalid document';
  END IF;
  INSERT INTO public.project_docs (project_id, state) VALUES (p_project, p_state)
  ON CONFLICT (project_id) DO NOTHING;
END;
$$;

-- Everything after change `p_after`, read in one consistent look. Null when nothing exists yet.
CREATE FUNCTION public.pull_project_doc(p_project uuid, p_after bigint)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'seq', d.seq,
    'state_seq', d.state_seq,
    'state', CASE WHEN p_after < 0 OR d.state_seq > p_after THEN d.state END,
    'updates', coalesce((
      SELECT jsonb_agg(u.data ORDER BY u.seq)
      FROM public.project_updates u
      WHERE u.project_id = d.project_id AND u.seq > p_after
    ), '[]'::jsonb)
  )
  FROM public.project_docs d
  WHERE d.project_id = p_project;
$$;

-- Adds one change and rings the project's channel (no content is sent).
CREATE FUNCTION public.push_project_update(p_project uuid, p_data text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
BEGIN
  IF p_project NOT IN (SELECT public.editable_project_ids()) THEN
    RAISE EXCEPTION 'Not allowed to edit this project' USING ERRCODE = '42501';
  END IF;
  IF p_data IS NULL OR length(p_data) NOT BETWEEN 1 AND 20000000 THEN
    RAISE EXCEPTION 'Invalid change';
  END IF;
  -- The row lock makes changes of one project visible strictly in the order of their numbers.
  UPDATE public.project_docs SET seq = seq + 1 WHERE project_id = p_project RETURNING seq INTO v_seq;
  IF v_seq IS NULL THEN
    RAISE EXCEPTION 'The live document does not exist';
  END IF;
  INSERT INTO public.project_updates (project_id, seq, data, author_id)
  VALUES (p_project, v_seq, p_data, auth.uid());
  PERFORM realtime.send(
    jsonb_build_object('seq', v_seq), 'update', 'project:' || p_project::text, true
  );
  RETURN v_seq;
END;
$$;

-- Replaces the snapshot by one that already contains every change up to `p_upto`.
CREATE FUNCTION public.compact_project_doc(p_project uuid, p_state text, p_upto bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_project NOT IN (SELECT public.editable_project_ids()) THEN
    RAISE EXCEPTION 'Not allowed to edit this project' USING ERRCODE = '42501';
  END IF;
  IF p_state IS NULL OR length(p_state) > 20000000 THEN
    RAISE EXCEPTION 'Invalid document';
  END IF;
  UPDATE public.project_docs SET state = p_state, state_seq = p_upto
  WHERE project_id = p_project AND state_seq < p_upto AND seq >= p_upto;
  IF FOUND THEN
    DELETE FROM public.project_updates WHERE project_id = p_project AND seq <= p_upto;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seed_project_doc(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.pull_project_doc(uuid, bigint) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.push_project_update(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.compact_project_doc(uuid, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_project_doc(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pull_project_doc(uuid, bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.push_project_update(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.compact_project_doc(uuid, text, bigint) TO authenticated, service_role;

-- Suggested changes --------------------------------------------------------------------------
CREATE TABLE public.project_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid(),
  author_name text NOT NULL DEFAULT '',
  file text NOT NULL,
  -- Where the change belongs, as positions inside the live document.
  anchor jsonb NOT NULL,
  original text NOT NULL DEFAULT '',
  replacement text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_suggestions_status CHECK (status IN ('open', 'accepted', 'rejected')),
  CONSTRAINT project_suggestions_size CHECK (
    char_length(file) BETWEEN 1 AND 300
    AND char_length(original) <= 100000
    AND char_length(replacement) <= 100000
    AND pg_column_size(anchor) <= 2000
  )
);
CREATE INDEX project_suggestions_project_idx ON public.project_suggestions (project_id, created_at);
ALTER TABLE public.project_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_suggestions FROM anon, authenticated;
GRANT SELECT, DELETE ON public.project_suggestions TO authenticated;
GRANT INSERT (project_id, file, anchor, original, replacement) ON public.project_suggestions TO authenticated;
GRANT UPDATE (status) ON public.project_suggestions TO authenticated;
GRANT ALL ON public.project_suggestions TO service_role;

CREATE POLICY "Project members read suggestions" ON public.project_suggestions
  FOR SELECT TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR project_id IN (select public.shared_project_ids())
  );
CREATE POLICY "Commenters and editors suggest changes" ON public.project_suggestions
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (select auth.uid()) AND project_id IN (select public.commentable_project_ids())
  );
CREATE POLICY "Editors decide on suggestions" ON public.project_suggestions
  FOR UPDATE TO authenticated
  USING (project_id IN (select public.editable_project_ids()))
  WITH CHECK (project_id IN (select public.editable_project_ids()));
CREATE POLICY "Authors and owners withdraw suggestions" ON public.project_suggestions
  FOR DELETE TO authenticated
  USING (
    project_id IN (select public.owned_project_ids())
    OR (author_id = (select auth.uid()) AND project_id IN (select public.shared_project_ids()))
  );

CREATE FUNCTION public.project_suggestions_decide()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status <> 'open' OR NEW.status = 'open' THEN
    RAISE EXCEPTION 'This suggestion was already decided';
  END IF;
  NEW.decided_by := auth.uid();
  NEW.decided_at := now();
  RETURN NEW;
END;
$$;
CREATE FUNCTION public.project_suggestions_ring()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM realtime.send(
    '{}'::jsonb, 'suggestion', 'project:' || coalesce(NEW.project_id, OLD.project_id)::text, true
  );
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.project_suggestions_ring() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER project_suggestions_author
  BEFORE INSERT ON public.project_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.collab_author_name();
CREATE TRIGGER project_suggestions_decide
  BEFORE UPDATE ON public.project_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.project_suggestions_decide();
CREATE TRIGGER project_suggestions_ring
  AFTER INSERT OR UPDATE OR DELETE ON public.project_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.project_suggestions_ring();

-- Invitation emails --------------------------------------------------------------------------
-- One row per email the server sent, to limit how many one person can trigger. Server only.
CREATE TABLE public.invite_emails (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invite_emails_user_idx ON public.invite_emails (user_id, sent_at);
ALTER TABLE public.invite_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invite_emails FROM anon, authenticated;
GRANT ALL ON public.invite_emails TO service_role;
