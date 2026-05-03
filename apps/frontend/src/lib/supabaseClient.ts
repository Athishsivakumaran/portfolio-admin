import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient {
  if (!hasSupabaseConfig) {
    throw new Error("Missing Supabase environment configuration for the frontend app.");
  }

  if (!client) {
    client = createClient(supabaseUrl as string, supabaseAnonKey as string);
  }

  return client;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const value = Reflect.get(getSupabaseClient(), prop, receiver);
    return typeof value === "function" ? value.bind(getSupabaseClient()) : value;
  },
});

