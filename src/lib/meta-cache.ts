import { revalidateTag, updateTag } from "next/cache";
import { supabase as staticClient } from "@/lib/supabase";

const STORAGE_BUCKET = "trb-media";

/**
 * Fetches a JSON metadata object directly from Supabase Storage without HTTP caching.
 * Safe to invoke inside `unstable_cache` (does not access cookies/headers) and before
 * admin mutations so concurrent edits are never overwritten by stale cache entries.
 */
export async function fetchStorageJsonUncached<T>(storagePath: string): Promise<T | null> {
  // 1. Direct cache-busted public URL fetch to bypass Cloudflare's max-age=3600 CDN cache
  try {
    const { data: pubData } = staticClient.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
    if (pubData?.publicUrl) {
      const res = await fetch(`${pubData.publicUrl}?t=${Date.now()}`, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
        },
      });
      if (res.ok) {
        const text = await res.text();
        return JSON.parse(text) as T;
      }
    }
  } catch {
    // Fall back to authenticated/anon storage SDK download
  }

  // 2. Storage SDK download fallback
  try {
    const { data, error } = await staticClient.storage
      .from(STORAGE_BUCKET)
      .download(storagePath);
    if (!error && data) {
      const text = await data.text();
      return JSON.parse(text) as T;
    }
  } catch {
    // Let caller handle local fallback
  }

  return null;
}

/**
 * Immediately invalidates a Next.js Data Cache tag after an admin mutation.
 * Uses `updateTag` in Server Actions for instant read-your-own-writes consistency,
 * falling back to `revalidateTag(tag, "max")` outside Server Actions.
 */
export function invalidateMetaTag(tag: string): void {
  try {
    updateTag(tag);
  } catch {
    try {
      revalidateTag(tag, "max");
    } catch {
      // Safe no-op outside request/build context
    }
  }
}
