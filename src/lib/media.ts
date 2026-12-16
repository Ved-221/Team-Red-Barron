import { LOCAL_MEDIA_FILES } from "./local-media-manifest";
import { supabaseUrl } from "./supabase/config";

/**
 * Media URL Resolver for Team Red Baron Website.
 *
 * Admin Panel is ACTIVE (`USE_LOCAL_MEDIA_CACHE = false`):
 * - Dynamic CMS metadata (achievements, departments, positions, testimonials) and all DB rows
 *   are read live from Supabase with 1-hour Data Cache + instant tag invalidation on admin edits.
 * - Existing immutable media assets mirrored in `public/media/` (`LOCAL_MEDIA_FILES`) are served
 *   from Vercel Edge CDN (`/media/...`) for 0 Supabase Cached Egress.
 * - Newly uploaded or replaced assets from `/admin` use unique timestamped filenames not in
 *   `LOCAL_MEDIA_FILES`, so they resolve directly to live Supabase Storage URLs and are cached
 *   for 30 days at Vercel's `/_next/image` edge (`minimumCacheTTL: 2592000`).
 */
export const USE_LOCAL_MEDIA_CACHE = false;

const supabaseStoragePrefix = supabaseUrl
  ? `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/trb-media/`
  : "";

export function supabaseMediaUrl(path: string): string {
  return supabaseStoragePrefix ? `${supabaseStoragePrefix}${path}` : `/media/${path}`;
}

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

/**
 * Normalizes a Supabase Storage object path to a known mirrored local `/media/` path
 * if and only if that immutable file exists in `LOCAL_MEDIA_FILES`.
 */
function resolveMirroredPath(rawPath: string): string | null {
  let normalized = rawPath.replace(/^\/+/, "");

  // Gallery assets were pre-converted to .webp in storage & public/media
  if (normalized.startsWith("gallery/") && !normalized.endsWith(".webp")) {
    const webpCandidate = normalized.replace(/\.(jpg|jpeg|png)$/i, ".webp");
    if (LOCAL_MEDIA_FILES.has(webpCandidate)) {
      normalized = webpCandidate;
    }
  }

  // Legacy broken hero reference resolves to optimized sponsors_hero_bg.webp
  if (normalized.startsWith("hero/") && normalized.includes("IMG_4588")) {
    normalized = "hero/sponsors_hero_bg.webp";
  }

  return LOCAL_MEDIA_FILES.has(normalized) ? `/media/${normalized}` : null;
}

/**
 * Resolves a media URL to a zero-egress Vercel Edge `/media/...` path when mirrored locally,
 * or returns the live Supabase Storage URL for newly uploaded / dynamic CMS assets.
 */
export function toLocalMediaUrl(url: string | null | undefined): string {
  if (!url) return "";

  if (url.startsWith("/media/")) {
    return url;
  }

  if (supabaseStoragePrefix && url.includes(supabaseStoragePrefix)) {
    const rawPath = safeDecode(url.split(supabaseStoragePrefix)[1].split("?")[0]);
    const localHit = resolveMirroredPath(rawPath);
    if (localHit) return localHit;
    return USE_LOCAL_MEDIA_CACHE ? `/media/${rawPath}` : url;
  }

  const marker = "/trb-media/";
  if (url.includes(marker)) {
    const rawPath = safeDecode(url.split(marker)[1].split("?")[0]);
    const localHit = resolveMirroredPath(rawPath);
    if (localHit) return localHit;
    return USE_LOCAL_MEDIA_CACHE ? `/media/${rawPath}` : url;
  }

  return url;
}
