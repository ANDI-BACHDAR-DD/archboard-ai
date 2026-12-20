import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

/**
 * The browser's Supabase client, used only for Realtime channels. It reads the session from the same cookies the
 * server sets, so private channels see the signed-in user. One per tab: each client opens its own WebSocket.
 */
export function browserSupabase(): SupabaseClient {
  client ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return client;
}
