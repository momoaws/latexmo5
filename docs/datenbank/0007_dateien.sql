-- Große Bilder im Dateispeicher und Umbenennen kommentierter Dateien.
-- Noch nicht angewendet; danach im Supabase-Projekt der App als Migration "project_files".

-- Images above 2 MB lie here as <project id>/<SHA-256 of the content>; the project's row only
-- names them (src/services/cloud-images.ts). Nobody reaches them without access to the project.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-images', 'project-images', false, 26214400,
  ARRAY['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp', 'application/pdf', 'application/postscript']
);

CREATE POLICY "Project members read images" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-images'
    AND (
      (storage.foldername(name))[1] IN (SELECT id::text FROM public.owned_project_ids() AS id)
      OR (storage.foldername(name))[1] IN (SELECT id::text FROM public.shared_project_ids() AS id)
    )
  );
CREATE POLICY "Project editors add images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'project-images'
    AND (storage.foldername(name))[1] IN (SELECT id::text FROM public.editable_project_ids() AS id)
  );
-- Only together with the project: what one browser no longer shows, another may still need.
CREATE POLICY "Project owners delete images" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'project-images'
    AND (storage.foldername(name))[1] IN (SELECT id::text FROM public.owned_project_ids() AS id)
  );

-- Comments keep their place when their file gets another name. As with the author's name, only a
-- database function may change it; signed-in users still cannot (current_user is their role).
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
          OR NEW.author_name IS DISTINCT FROM OLD.author_name
          OR NEW.file IS DISTINCT FROM OLD.file)
         AND current_user IN ('anon', 'authenticated'))
     OR NEW.line IS DISTINCT FROM OLD.line
     OR NEW.quote IS DISTINCT FROM OLD.quote
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only the resolved state of a comment can be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.move_file_comments(p_project uuid, p_from text, p_to text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_project NOT IN (SELECT public.editable_project_ids()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.project_comments SET file = p_to WHERE project_id = p_project AND file = p_from;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.move_file_comments(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_file_comments(uuid, text, text) TO authenticated;
