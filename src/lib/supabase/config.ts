export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

export function getSupabaseConfig() {
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !publishableKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }

  return [supabaseUrl, publishableKey] as const;
}

export function supabaseMediaUrl(path: string): string {
  return supabaseUrl
    ? `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/trb-media/${path}`
    : `/media/${path}`;
}
