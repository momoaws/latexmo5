import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * A second sign-in beside the open one, kept only in memory. It proves who somebody is without
 * replacing the session the studio works with, which would lose its second factor.
 */
export function separateClient() {
  return createClient<Database>(
    import.meta.env["VITE_SUPABASE_URL"],
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: "latex-studio-proof",
      },
    },
  );
}
