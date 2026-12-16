import { getSupabaseConfig } from "@/lib/supabase/config";
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    ...getSupabaseConfig()
  );
}
