import { LANGUAGES, SONGS } from "@/data/songs";
import { LanguageId, Song } from "@/types/party";

const catalogCache = new Map<LanguageId, Song[]>();
const pendingRequests = new Map<LanguageId, Promise<Song[]>>();

export function getCatalogUrl(lang: LanguageId): string {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  return `${basePath}/catalog/${lang}.json`;
}

export function getCachedCatalogSongs(langs?: LanguageId[]): Song[] {
  const targetLangs = langs ?? LANGUAGES.map((l) => l.id);
  const combined: Song[] = [];
  const seen = new Set<string>();

  for (const lang of targetLangs) {
    const list = catalogCache.get(lang);
    if (list) {
      for (const s of list) {
        if (!seen.has(s.youtubeId)) {
          seen.add(s.youtubeId);
          combined.push(s);
        }
      }
    }
  }

  // Always include seed songs for any requested language not yet cached
  for (const s of SONGS) {
    if (targetLangs.includes(s.language) && !seen.has(s.youtubeId)) {
      seen.add(s.youtubeId);
      combined.push(s);
    }
  }

  return combined;
}

export async function loadLanguageCatalog(lang: LanguageId): Promise<Song[]> {
  const cached = catalogCache.get(lang);
  if (cached) return cached;

  const existing = pendingRequests.get(lang);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(getCatalogUrl(lang));
      if (!res.ok) throw new Error(`Catalog ${lang} HTTP ${res.status}`);
      const data = (await res.json()) as Song[];
      catalogCache.set(lang, data);
      return data;
    } catch {
      const fallback = SONGS.filter((s) => s.language === lang);
      catalogCache.set(lang, fallback);
      return fallback;
    } finally {
      pendingRequests.delete(lang);
    }
  })();

  pendingRequests.set(lang, promise);
  return promise;
}

export async function loadLanguagesCatalog(
  langs: LanguageId[]
): Promise<Song[]> {
  const unique = Array.from(new Set(langs));
  const lists = await Promise.all(unique.map((l) => loadLanguageCatalog(l)));
  const seen = new Set<string>();
  const merged: Song[] = [];
  for (const list of lists) {
    for (const s of list) {
      if (!seen.has(s.youtubeId)) {
        seen.add(s.youtubeId);
        merged.push(s);
      }
    }
  }
  return merged;
}

export async function loadAllCatalogs(): Promise<Song[]> {
  return loadLanguagesCatalog(LANGUAGES.map((l) => l.id));
}
