import { SavedSet, Song, SongRequestEntry } from "@/types/party";

const KEYS = {
  HOOKS: "remix_party_tuned_hooks_v1",
  SETS: "remix_party_saved_sets_v1",
  REQUESTS: "remix_party_requests_v1",
  CUSTOM_SONGS: "remix_party_custom_songs_v1",
} as const;

export type HookOverride = {
  hookStart: number;
  hookEnd: number;
};

export const EMPTY_HOOKS: Record<string, HookOverride> = {};
export const EMPTY_SETS: SavedSet[] = [];
export const EMPTY_SONGS: Song[] = [];

const STORAGE_EVENT = "remix-party-storage";
const snapshotCache = new Map<string, { raw: string | null; value: unknown }>();

function readJsonCached<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    const cached = snapshotCache.get(key);
    if (cached && cached.raw === raw) {
      return cached.value as T;
    }
    const parsed = raw ? (JSON.parse(raw) as T) : fallback;
    snapshotCache.set(key, { raw, value: parsed });
    return parsed;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(value);
    window.localStorage.setItem(key, raw);
    snapshotCache.set(key, { raw, value });
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function subscribeStorage(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener();
  window.addEventListener("storage", handler);
  window.addEventListener(STORAGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(STORAGE_EVENT, handler);
  };
}

export function getTunedHooks(): Record<string, HookOverride> {
  return readJsonCached<Record<string, HookOverride>>(KEYS.HOOKS, EMPTY_HOOKS);
}

export function saveTunedHook(
  songId: string,
  hookStart: number,
  hookEnd: number
): void {
  const hooks = getTunedHooks();
  const next = {
    ...hooks,
    [songId]: {
      hookStart: Math.max(0, Math.round(hookStart)),
      hookEnd: Math.max(Math.round(hookStart) + 10, Math.round(hookEnd)),
    },
  };
  writeJson(KEYS.HOOKS, next);
}

export function applyHookOverride(
  song: Song,
  hooks: Record<string, HookOverride>
): Song {
  const override = hooks[song.id];
  if (!override) return song;
  return {
    ...song,
    hookStart: Math.min(override.hookStart, Math.max(0, song.durationSec - 15)),
    hookEnd: Math.min(override.hookEnd, song.durationSec),
  };
}

export function getSavedSets(): SavedSet[] {
  return readJsonCached<SavedSet[]>(KEYS.SETS, EMPTY_SETS);
}

export function saveSet(set: SavedSet): SavedSet[] {
  const current = getSavedSets().filter((item) => item.id !== set.id);
  const next = [set, ...current].slice(0, 20);
  writeJson(KEYS.SETS, next);
  return next;
}

export function deleteSavedSet(id: string): SavedSet[] {
  const next = getSavedSets().filter((item) => item.id !== id);
  writeJson(KEYS.SETS, next);
  return next;
}

export function getSongRequests(): SongRequestEntry[] {
  return readJsonCached<SongRequestEntry[]>(KEYS.REQUESTS, []);
}

export function addSongRequest(text: string, youtubeId?: string): SongRequestEntry {
  const entry: SongRequestEntry = {
    id: `req-${Date.now()}`,
    text: text.trim(),
    createdAt: new Date().toISOString(),
    youtubeId,
  };
  const next = [entry, ...getSongRequests()].slice(0, 50);
  writeJson(KEYS.REQUESTS, next);
  return entry;
}

export function getCustomSongs(): Song[] {
  return readJsonCached<Song[]>(KEYS.CUSTOM_SONGS, EMPTY_SONGS);
}

export function addCustomSong(song: Song): Song[] {
  const current = getCustomSongs().filter((s) => s.id !== song.id);
  const next = [song, ...current].slice(0, 50);
  writeJson(KEYS.CUSTOM_SONGS, next);
  return next;
}

export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes("youtu.be")) {
      const id = url.pathname.replace(/^\//, "").slice(0, 11);
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split("/").filter(Boolean);
      const last = parts[parts.length - 1];
      if (last && /^[A-Za-z0-9_-]{11}$/.test(last)) return last;
    }
  } catch {
    return null;
  }
  return null;
}
