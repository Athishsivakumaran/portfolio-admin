import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasSupabaseConfig, requireSupabaseConfig } from "@/lib/supabase/env";

export { hasSupabaseConfig };

let client: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = requireSupabaseConfig();

  if (!client) {
    client = createBrowserClient(supabaseUrl, supabaseAnonKey);
  }

  return client;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const value = Reflect.get(getSupabaseClient(), prop, receiver);
    return typeof value === "function" ? value.bind(getSupabaseClient()) : value;
  },
});

