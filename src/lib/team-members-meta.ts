import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { supabase as staticClient } from "@/lib/supabase";
import { USE_LOCAL_MEDIA_CACHE } from "@/lib/media";
import { fetchStorageJsonUncached, invalidateMetaTag } from "@/lib/meta-cache";
import fs from "fs/promises";
import path from "path";

const MEMBERS_META_FILE = path.join(process.cwd(), "src", "data", "team_members_meta.json");
const STORAGE_BUCKET = "trb-media";
const STORAGE_PATH = "meta/team_members_positions.json";
const POSITIONS_CACHE_TAG = "meta-team-positions";

let memoryCache: Record<string, string> | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 300_000; // 5 minutes in-memory TTL alongside 1-hour Next.js Data Cache

async function getClient() {
  try {
    return await createClient();
  } catch {
    return staticClient;
  }
}

export function isColumnMissingError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("does not exist") ||
    msg.includes("could not find") ||
    msg.includes("schema cache") ||
    msg.includes("column")
  );
}

async function readUncachedMemberPositions(): Promise<Record<string, string>> {
  if (USE_LOCAL_MEDIA_CACHE) {
    try {
      const localMetaPath = path.join(process.cwd(), "public", "media", "meta", "team_members_positions.json");
      const raw = await fs.readFile(localMetaPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch {
      // Fall through to remote if local read fails
    }
  }

  const remoteParsed = await fetchStorageJsonUncached<Record<string, string>>(STORAGE_PATH);
  if (remoteParsed && typeof remoteParsed === "object") {
    return remoteParsed;
  }

  try {
    const raw = await fs.readFile(MEMBERS_META_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
    // empty fallback
  }

  return {};
}

const getCachedStorageMemberPositions = unstable_cache(
  async () => readUncachedMemberPositions(),
  ["trb-team-members-positions-v1"],
  { revalidate: 3600, tags: [POSITIONS_CACHE_TAG] }
);

export async function getMemberPositions(): Promise<Record<string, string>> {
  const now = Date.now();
  if (memoryCache && now - lastFetchTime < CACHE_TTL_MS) {
    return { ...memoryCache };
  }

  const result = await getCachedStorageMemberPositions();
  memoryCache = result;
  lastFetchTime = now;
  return { ...result };
}

export async function getMemberPosition(memberId: string): Promise<string> {
  if (!memberId) return "";
  const all = await getMemberPositions();
  return all[memberId] || "";
}

export async function saveMemberPosition(memberId: string, position: string): Promise<void> {
  if (!memberId) return;
  const all = await readUncachedMemberPositions();
  const cleanPos = (position || "").trim();

  if (cleanPos) {
    all[memberId] = cleanPos;
  } else {
    delete all[memberId];
  }

  memoryCache = { ...all };
  lastFetchTime = Date.now();

  const jsonStr = JSON.stringify(all, null, 2);

  // 1. Save to Supabase Storage with cacheControl: '0'
  // Try both getClient() and staticClient to guarantee write succeeds regardless of auth context
  const clients = [staticClient];
  try {
    const sc = await getClient();
    if (sc !== staticClient) clients.unshift(sc);
  } catch {}

  for (const client of clients) {
    try {
      const { error } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(STORAGE_PATH, jsonStr, {
          upsert: true,
          contentType: "application/json",
          cacheControl: "0",
        });
      if (!error) {
        break;
      } else {
        console.warn("Supabase storage position upload warning:", error.message);
      }
    } catch (err) {
      console.warn("Could not sync position to Supabase storage:", err);
    }
  }

  // 2. Local file write (for local dev environments)
  try {
    await fs.mkdir(path.dirname(MEMBERS_META_FILE), { recursive: true });
    await fs.writeFile(MEMBERS_META_FILE, jsonStr, "utf-8");
  } catch {
    // Read-only filesystem in serverless environments, safe to ignore
  }

  invalidateMetaTag(POSITIONS_CACHE_TAG);
}

export async function deleteMemberPosition(memberId: string): Promise<void> {
  if (!memberId) return;
  const all = await readUncachedMemberPositions();
  if (memberId in all) {
    delete all[memberId];
    memoryCache = { ...all };
    lastFetchTime = Date.now();

    const jsonStr = JSON.stringify(all, null, 2);

    const clients = [staticClient];
    try {
      const sc = await getClient();
      if (sc !== staticClient) clients.unshift(sc);
    } catch {}

    for (const client of clients) {
      try {
        const { error } = await client.storage
          .from(STORAGE_BUCKET)
          .upload(STORAGE_PATH, jsonStr, {
            upsert: true,
            contentType: "application/json",
            cacheControl: "0",
          });
        if (!error) break;
      } catch {}
    }

    try {
      await fs.writeFile(MEMBERS_META_FILE, jsonStr, "utf-8");
    } catch {
      // Safe to ignore on read-only serverless filesystems
    }

    invalidateMetaTag(POSITIONS_CACHE_TAG);
  }
}
