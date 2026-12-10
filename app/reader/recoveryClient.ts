import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const RECOVERY_STORAGE_KEY = "freereader-password-recovery";
let client: SupabaseClient | null | undefined;

// A reset link authorizes only password setup. Never publish that session to
// the normal app client, localStorage, or other tabs as a signed-in account.
export function passwordRecoveryClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const memory = new Map<string, string>();
  client = url && key ? createClient(url, key, { auth: {
    storageKey: RECOVERY_STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
    storage: {
      getItem: (key) => { try { return sessionStorage.getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; } },
      setItem: (key, value) => { memory.set(key, value); try { sessionStorage.setItem(key, value); } catch { /* Recovery still works in memory. */ } },
      removeItem: (key) => { memory.delete(key); try { sessionStorage.removeItem(key); } catch { /* Storage may be unavailable. */ } },
    },
  } }) : null;
  return client;
}
