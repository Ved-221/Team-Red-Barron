import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./config";

export function createClient() {
  return createBrowserClient(...getSupabaseConfig());
}
