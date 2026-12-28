-- Wer an einem Projekt mitarbeitet, mit Namen: für @Erwähnungen in Kommentaren und für die Namen an
-- verfolgten Änderungen. Ändert keine Tabelle und keine bestehende Funktion.

-- Names follow the same rule as in comments and presence: the profile name, or else the part of the
-- address before the @. Never the address itself, and only for members of the project.
CREATE FUNCTION public.project_people(p_project uuid)
RETURNS TABLE (id uuid, name text, role text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.id, coalesce(nullif(btrim(f.display_name), ''), split_part(u.email, '@', 1), 'Gast'), m.role
  FROM (
    SELECT p.user_id, NULL::text AS email, 'owner' AS role FROM public.projects p WHERE p.id = p_project
    UNION ALL
    SELECT NULL, s.email, s.role FROM public.project_shares s WHERE s.project_id = p_project
  ) m
  JOIN auth.users u
    ON u.id = m.user_id OR (lower(u.email) = m.email AND u.email_confirmed_at IS NOT NULL)
  LEFT JOIN public.profiles f ON f.id = u.id
  WHERE public.project_role(p_project) IS NOT NULL
  ORDER BY 2, 1;
$$;
REVOKE EXECUTE ON FUNCTION public.project_people(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_people(uuid) TO authenticated;
