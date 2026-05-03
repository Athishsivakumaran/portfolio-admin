import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";

export async function getReadySession(timeoutMs = 2500): Promise<Session | null> {
  const initial = await supabase.auth.getSession();
  if (initial.error) {
    throw initial.error;
  }

  if (initial.data.session) {
    return initial.data.session;
  }

  return new Promise<Session | null>((resolve) => {
    let settled = false;

    const finish = (session: Session | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription.unsubscribe();
      resolve(session);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        finish(session ?? null);
      }
    });
  });
}
