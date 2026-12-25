import { useCallback, useEffect, useRef } from "react";
import { ChangeLog, noteChanges } from "@/services/change-log";
import type { LiveDoc } from "@/services/live-doc";

/** Writes down what this person changes in the open cloud project. */
export function useChangeLog(options: {
  doc: LiveDoc | null;
  projectId: string | null;
  canEdit: boolean;
}): () => Promise<void> {
  const { doc, projectId, canEdit } = options;
  const log = useRef<ChangeLog | null>(null);
  const writing = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!doc || !projectId || !canEdit) return;
    const next = new ChangeLog(doc, (changes) => {
      writing.current = writing.current.then(() => noteChanges(projectId, changes));
    });
    log.current = next;
    const leave = () => {
      if (document.visibilityState === "hidden") next.flush();
    };
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      log.current = null;
      next.destroy();
    };
  }, [doc, projectId, canEdit]);
  return useCallback(async () => {
    log.current?.flush();
    await writing.current;
  }, []);
}
