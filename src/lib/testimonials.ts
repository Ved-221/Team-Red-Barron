import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { supabase as staticClient } from "@/lib/supabase";
import { USE_LOCAL_MEDIA_CACHE } from "@/lib/media";
import { fetchStorageJsonUncached, invalidateMetaTag } from "@/lib/meta-cache";
import fs from "fs/promises";
import path from "path";

export interface SponsorTestimonial {
  id: string;
  quote: string;
  name: string;
  company: string;
  tier: string;
  website_url?: string;
  sort_order: number;
}

const TESTIMONIALS_FILE = path.join(process.cwd(), "src", "data", "testimonials.json");
const TESTIMONIALS_STORAGE_PATH = "meta/testimonials.json";
const TESTIMONIALS_CACHE_TAG = "meta-testimonials";

let memoryCache: SponsorTestimonial[] | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 300_000; // 5 minutes in-memory TTL alongside 1-hour Next.js Data Cache

async function getClient() {
  try {
    return await createClient();
  } catch {
    return staticClient;
  }
}

async function readUncachedTestimonials(): Promise<SponsorTestimonial[]> {
  if (USE_LOCAL_MEDIA_CACHE) {
    try {
      const localMetaPath = path.join(process.cwd(), "public", "media", "meta", "testimonials.json");
      const raw = await fs.readFile(localMetaPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      }
    } catch {
      // Fall through to remote if local read fails
    }
  }

  const remoteParsed = await fetchStorageJsonUncached<SponsorTestimonial[]>(TESTIMONIALS_STORAGE_PATH);
  if (Array.isArray(remoteParsed) && remoteParsed.length > 0) {
    return remoteParsed.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }

  try {
    const raw = await fs.readFile(TESTIMONIALS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
  } catch {
    // fallback
  }

  return [];
}

const getCachedStorageTestimonials = unstable_cache(
  async () => readUncachedTestimonials(),
  ["trb-testimonials-storage-v1"],
  { revalidate: 3600, tags: [TESTIMONIALS_CACHE_TAG] }
);

export async function getTestimonials(): Promise<SponsorTestimonial[]> {
  const now = Date.now();
  if (memoryCache && now - lastFetchTime < CACHE_TTL_MS) {
    return [...memoryCache];
  }

  const result = await getCachedStorageTestimonials();
  memoryCache = result;
  lastFetchTime = now;
  return [...result];
}

async function writeTestimonials(items: SponsorTestimonial[]): Promise<void> {
  const jsonStr = JSON.stringify(items, null, 2);
  memoryCache = [...items];
  lastFetchTime = Date.now();

  const clients = [staticClient];
  try {
    const sc = await getClient();
    if (sc !== staticClient) clients.unshift(sc);
  } catch {}

  for (const client of clients) {
    try {
      const { error } = await client.storage
        .from("trb-media")
        .upload(TESTIMONIALS_STORAGE_PATH, jsonStr, {
          upsert: true,
          contentType: "application/json",
          cacheControl: "0",
        });
      if (!error) break;
    } catch {}
  }

  try {
    await fs.mkdir(path.dirname(TESTIMONIALS_FILE), { recursive: true });
    await fs.writeFile(TESTIMONIALS_FILE, jsonStr, "utf-8");
  } catch (err) {
    // Read-only filesystem in serverless (e.g. Vercel Lambda) is expected
    console.warn("Could not write testimonials.json locally (serverless read-only filesystem):", err);
  }

  invalidateMetaTag(TESTIMONIALS_CACHE_TAG);
}

export async function saveTestimonial(data: Omit<SponsorTestimonial, "id"> & { id?: string }): Promise<SponsorTestimonial[]> {
  const current = await readUncachedTestimonials();
  const id = data.id || `testimonial-${Date.now()}`;
  
  const existingIdx = current.findIndex(t => t.id === id);
  const record: SponsorTestimonial = {
    id,
    quote: data.quote.trim(),
    name: data.name.trim(),
    company: data.company.trim(),
    tier: data.tier.trim(),
    website_url: data.website_url ? data.website_url.trim() : "",
    sort_order: Number.isFinite(data.sort_order) ? data.sort_order : current.length,
  };

  if (existingIdx >= 0) {
    current[existingIdx] = record;
  } else {
    current.push(record);
  }

  current.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  await writeTestimonials(current);
  return current;
}

export async function removeTestimonial(id: string): Promise<SponsorTestimonial[]> {
  const current = await readUncachedTestimonials();
  const filtered = current.filter(t => t.id !== id);
  await writeTestimonials(filtered);
  return filtered;
}
