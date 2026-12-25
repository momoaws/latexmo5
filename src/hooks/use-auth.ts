import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { needsCode } from "@/services/sign-in";

/**
 * The signed-in user, restored from the saved session on page load. `ready` turns true once the
 * saved session has been read, so the UI never flashes "signed out" for a signed-in visitor.
 * While the code of the second factor is missing, `locked` is true and everything else waits as if
 * the session were still being read: the database would refuse every request.
 */
export function useAuth(): { user: User | null; ready: boolean; locked: boolean } {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const waits = session !== null && needsCode(session);
      const next = waits ? null : (session?.user ?? null);
      // Token refreshes keep the same person: keep the same object so nothing reloads.
      setUser((previous) => (previous?.id === next?.id ? previous : next));
      setLocked(waits);
      setReady(!waits);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { user, ready, locked };
}
