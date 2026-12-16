import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./supabase/config";

export const supabase = createClient(...getSupabaseConfig());
