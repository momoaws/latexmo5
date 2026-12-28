import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "@/lib/i18n";
import { listAuthors, listPeople, namesOf, type Person } from "@/services/project-people";

/**
 * Who works on the open project. `seen` are people whose name the studio met anyway, in comments or
 * because they are here right now; `stamp` changes when somebody may have come or gone.
 */
export function usePeople(options: { projectId: string | null; seen: Person[]; stamp: string }) {
  const { projectId, seen, stamp } = options;
  const [members, setMembers] = useState<Person[] | null>(null);
  const [authors, setAuthors] = useState<Person[]>([]);
  useEffect(() => {
    setMembers(null);
    setAuthors([]);
  }, [projectId]);
  useEffect(() => {
    if (!projectId) return;
    let gone = false;
    void listPeople(projectId)
      .then((list) => !gone && setMembers(list))
      .catch((error: unknown) => console.error("project_people", error));
    void listAuthors(projectId).then((list) => !gone && setAuthors(list));
    return () => {
      gone = true;
    };
  }, [projectId, stamp]);
  const names = useMemo(() => namesOf(members ?? [], seen, authors), [members, seen, authors]);
  const people = useMemo<Person[]>(
    // Without the list from the database everybody counts whose name is known here.
    () => (members ?? [...names].map(([id, name]) => ({ id, name }))),
    [members, names],
  );
  return {
    /** Members who can be mentioned. */
    people,
    name: useCallback((id: string) => names.get(id) ?? t("Ehemaliges Mitglied"), [names]),
  };
}
