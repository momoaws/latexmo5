import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveDoc } from "@/services/live-doc";
import {
  EVERYONE,
  TrackRecorder,
  decideTracked,
  hasTracked,
  isTracking,
  setTracking,
  trackedChanges,
  tracksEveryone,
  type TrackedChange,
} from "@/services/track-changes";

const PAUSE = 300;
const NONE: TrackedChange[] = [];

/** Notes this person's changes while tracking is on, and lists the open ones of the whole project. */
export function useTracking(options: {
  doc: LiveDoc | null;
  userId: string | null;
  canEdit: boolean;
}) {
  const { doc, userId, canEdit } = options;
  const [on, setOn] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const [changes, setChanges] = useState(NONE);
  const recorder = useRef<TrackRecorder | null>(null);

  useEffect(() => {
    if (!doc || !userId || !canEdit) return;
    const next = new TrackRecorder(doc, userId);
    recorder.current = next;
    return () => {
      recorder.current = null;
      next.destroy();
    };
  }, [doc, userId, canEdit]);

  useEffect(() => {
    if (!doc || !userId) return;
    let timer: number | null = null;
    const read = () => {
      timer = null;
      setOn(isTracking(doc, userId));
      setEveryone(tracksEveryone(doc));
      const files = Object.keys(doc.files()).filter((file) => hasTracked(doc, file));
      setChanges(files.length ? files.flatMap((file) => trackedChanges(doc, file)) : NONE);
    };
    const follow = () => {
      timer ??= window.setTimeout(read, PAUSE);
    };
    read();
    doc.doc.on("afterTransaction", follow);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      doc.doc.off("afterTransaction", follow);
      setOn(false);
      setEveryone(false);
      setChanges(NONE);
    };
  }, [doc, userId]);

  return {
    /** Whether what this person writes is noted, by their own choice or for everybody. */
    on,
    everyone,
    changes,
    track: useCallback(
      (value: boolean) => {
        if (doc && userId) setTracking(doc, userId, value);
        setOn(value);
      },
      [doc, userId],
    ),
    trackEveryone: useCallback(
      (value: boolean) => {
        if (!doc || !userId) return;
        setTracking(doc, EVERYONE, value);
        if (!value) setTracking(doc, userId, false);
        setEveryone(value);
        setOn(value);
      },
      [doc, userId],
    ),
    /** False when somebody else had already decided. */
    decide: useCallback(
      (list: TrackedChange[], accept: boolean): boolean => {
        if (!doc) return false;
        recorder.current?.flush();
        let done = false;
        for (const file of new Set(list.map((change) => change.file)))
          done =
            decideTracked(
              doc,
              file,
              list.filter((change) => change.file === file),
              accept,
            ) || done;
        return done;
      },
      [doc],
    ),
    flush: useCallback(() => recorder.current?.flush(), []),
  };
}
