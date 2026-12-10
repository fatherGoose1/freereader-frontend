import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { detectSignInCallback } from "./passwordRecovery";

let client: SupabaseClient | null | undefined;

export function supabaseClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: detectSignInCallback } })
    : null;
  return client;
}
