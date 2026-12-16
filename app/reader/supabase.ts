import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { detectSignInCallback } from "./passwordRecovery";

export function accountLabel(user: User): string {
  if (user.email && !user.email.toLowerCase().endsWith("@privaterelay.appleid.com")) return user.email;
  if (user.app_metadata?.provider === "apple" || user.app_metadata?.providers?.includes("apple")
    || user.email?.toLowerCase().endsWith("@privaterelay.appleid.com")) return "Apple account";
  return "Signed in";
}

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
