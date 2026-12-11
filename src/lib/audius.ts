import { GenreId, LanguageId, Song } from "@/types/party";

const AUDIUS_BASE = "https://api.audius.co/v1";
const APP_NAME = "RemixParty";

interface AudiusTrackRaw {
  id: string;
  title: string;
  duration: number;
  is_streamable?: boolean;
  genre?: string;
  user?: { name?: string };
  artwork?: { "150x150"?: string; "480x480"?: string };
}

function mapAudiusTrack(
  t: AudiusTrackRaw,
  language: LanguageId = "hindi"
): Song {
  const dur = Math.max(60, Math.round(t.duration || 180));
  const hookStart = Math.max(10, Math.min(dur - 25, Math.round(dur * 0.22)));
  const hookEnd = Math.min(dur - 5, hookStart + 62);
  const cleanTitle = (t.title || "Untitled Mix")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    id: `audius-${t.id}`,
    youtubeId: `audius-${t.id}`,
    title: cleanTitle.slice(0, 64) || "Untitled Mix",
    artist: t.user?.name || "Audius DJ",
    language,
    genres: ["dance", "party"],
    energy: 9,
    durationSec: dur,
    hookStart,
    hookEnd,
    streamUrl: `${AUDIUS_BASE}/tracks/${encodeURIComponent(t.id)}/stream?app_name=${APP_NAME}`,
    artworkUrl: t.artwork?.["480x480"] || t.artwork?.["150x150"],
    source: "audius",
  };
}

export async function searchAudiusTracks(
  query: string,
  language: LanguageId = "hindi"
): Promise<Song[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const res = await fetch(
      `${AUDIUS_BASE}/tracks/search?query=${encodeURIComponent(q)}&app_name=${APP_NAME}`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: AudiusTrackRaw[] };
    const list = (json.data ?? []).filter(
      (t) =>
        t.id &&
        t.is_streamable !== false &&
        t.duration >= 60 &&
        t.duration <= 900
    );
    return list.map((t) => mapAudiusTrack(t, language));
  } catch {
    return [];
  }
}

export async function fetchAudiusTrending(): Promise<Song[]> {
  try {
    const res = await fetch(
      `${AUDIUS_BASE}/tracks/trending?app_name=${APP_NAME}`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: AudiusTrackRaw[] };
    const list = (json.data ?? []).filter(
      (t) =>
        t.id &&
        t.is_streamable !== false &&
        t.duration >= 90 &&
        t.duration <= 600
    );
    return list.map((t) => mapAudiusTrack(t, "english"));
  } catch {
    return [];
  }
}

const LANG_AUDIUS_QUERIES: Record<LanguageId, string[]> = {
  hindi: ["bollywood remix", "hindi remix", "bollywood dance"],
  punjabi: ["punjabi", "bhangra", "punjabi remix"],
  english: ["edm dance", "house party remix"],
  tamil: ["tamil remix"],
  telugu: ["telugu remix"],
  marathi: ["marathi dj", "bollywood remix"],
  haryanvi: ["punjabi", "desi hip hop"],
  bhojpuri: ["hindi remix", "desi hip hop"],
  gujarati: ["bollywood dance", "bhangra"],
  rajasthani: ["bollywood remix", "punjabi"],
  kannada: ["tamil remix", "bollywood dance"],
  malayalam: ["tamil remix", "edm dance"],
};

const GENRE_AUDIUS_HINTS: Partial<Record<GenreId, string>> = {
  retro: "retro remix",
  romantic: "lofi remix",
  wedding: "shaadi bhangra remix",
  "desi-hiphop": "desi hip hop",
  edm: "edm festival mix",
  party: "club remix",
  dance: "dance remix",
  sufi: "sufi remix",
  hiphop: "hip hop remix",
  pop: "pop remix",
};

export async function buildAudiusPartySet(
  languages: LanguageId[],
  options?: {
    artists?: string[];
    genresByLang?: Partial<Record<LanguageId, GenreId[]>>;
    limit?: number;
  }
): Promise<Song[]> {
  const targetLangs: LanguageId[] =
    languages.length > 0 ? languages : ["hindi", "punjabi", "english"];

  const queries = new Set<string>();
  for (const artist of options?.artists ?? []) {
    const clean = artist.trim();
    if (clean) queries.add(`${clean} remix`);
    if (queries.size >= 4) break;
  }
  for (const lang of targetLangs) {
    const pickedGenres = options?.genresByLang?.[lang] ?? [];
    for (const g of pickedGenres) {
      const hint = GENRE_AUDIUS_HINTS[g];
      if (hint) queries.add(`${lang} ${hint}`);
      if (queries.size >= 7) break;
    }
    for (const q of LANG_AUDIUS_QUERIES[lang] ?? ["bollywood remix"]) {
      queries.add(q);
      if (queries.size >= 7) break;
    }
    if (queries.size >= 7) break;
  }

  const [trending, ...searched] = await Promise.all([
    fetchAudiusTrending(),
    ...Array.from(queries).map((q) => searchAudiusTracks(q, targetLangs[0])),
  ]);

  const seen = new Set<string>();
  const combined: Song[] = [];

  // Prioritize search matches matching chosen languages/artists, then fill with trending EDM/Dance
  for (const bucket of [...searched, trending]) {
    for (const s of bucket) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        combined.push(s);
      }
    }
  }

  return combined.slice(0, options?.limit ?? 30);
}
