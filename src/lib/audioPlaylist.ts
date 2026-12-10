import { LanguageId, Song } from "@/types/party";

const DIRECT_AUDIO_EXT_RE = /\.(mp3|m4a|wav|ogg|aac|flac|opus|webm)(\?.*)?$/i;

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function isDirectAudioUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!isHttpUrl(trimmed)) return false;
  if (trimmed.includes("youtube.com") || trimmed.includes("youtu.be")) {
    return false;
  }
  return DIRECT_AUDIO_EXT_RE.test(trimmed);
}

function titleFromAudioUrl(url: string, fallbackIndex: number): string {
  try {
    const pathname = new URL(url).pathname;
    const rawName = decodeURIComponent(pathname.split("/").pop() ?? "");
    const clean = rawName
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim();
    if (clean.length >= 2) return clean.slice(0, 64);
  } catch {
    // ignore malformed path
  }
  return `Custom MP3 ${fallbackIndex + 1}`;
}

export function buildSongFromAudioUrl(
  url: string,
  idx: number,
  options?: {
    title?: string;
    artist?: string;
    durationSec?: number;
    hookStart?: number;
    hookEnd?: number;
    artworkUrl?: string;
    language?: LanguageId;
  }
): Song {
  const cleanUrl = url.trim();
  const durationSec = Math.max(45, Math.round(options?.durationSec || 210));
  const hookStart = Math.max(
    0,
    Math.min(durationSec - 20, Math.round(options?.hookStart ?? 20))
  );
  const hookEnd = Math.min(
    durationSec,
    Math.max(hookStart + 15, Math.round(options?.hookEnd ?? hookStart + 62))
  );
  const hash = cleanUrl.slice(-12).replace(/[^a-zA-Z0-9]/g, "") || String(idx);

  return {
    id: `mp3-${Date.now()}-${idx}-${hash}`,
    youtubeId: `mp3-${idx}-${hash}`,
    title: (options?.title || titleFromAudioUrl(cleanUrl, idx)).slice(0, 64),
    artist: (options?.artist || "Custom Audio · Ad-Free").slice(0, 64),
    language: options?.language ?? "hindi",
    genres: ["dance", "party"],
    energy: 9,
    durationSec,
    hookStart,
    hookEnd,
    streamUrl: cleanUrl,
    artworkUrl: options?.artworkUrl,
    source: "local",
  };
}

export function parseDirectAudioInput(rawText: string): {
  directSongs: Song[];
  playlistUrls: string[];
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const directSongs: Song[] = [];
  const playlistUrls: string[] = [];

  for (const line of lines) {
    let customTitle: string | undefined;
    let candidateUrl = line;

    const pipeIdx = line.indexOf("|");
    if (pipeIdx > 0 && line.slice(pipeIdx + 1).trim().startsWith("http")) {
      customTitle = line.slice(0, pipeIdx).trim();
      candidateUrl = line.slice(pipeIdx + 1).trim();
    }

    if (!isHttpUrl(candidateUrl)) continue;
    if (
      candidateUrl.includes("youtube.com") ||
      candidateUrl.includes("youtu.be")
    ) {
      continue;
    }

    if (/\.(json|m3u|m3u8)(\?.*)?$/i.test(candidateUrl)) {
      playlistUrls.push(candidateUrl);
    } else {
      directSongs.push(
        buildSongFromAudioUrl(candidateUrl, directSongs.length, {
          title: customTitle,
        })
      );
    }
  }

  return { directSongs, playlistUrls };
}

interface RawPlaylistItem {
  title?: string;
  name?: string;
  artist?: string;
  author?: string;
  url?: string;
  streamUrl?: string;
  src?: string;
  durationSec?: number;
  duration?: number;
  hookStart?: number;
  hookEnd?: number;
  artworkUrl?: string;
  language?: LanguageId;
}

export async function loadRemoteAudioPlaylist(url: string): Promise<Song[]> {
  if (!isHttpUrl(url)) return [];
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const text = await res.text();
    const trimmed = text.trim();

    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed) as
        | RawPlaylistItem[]
        | { tracks?: RawPlaylistItem[]; songs?: RawPlaylistItem[] };
      const items = Array.isArray(parsed)
        ? parsed
        : parsed.tracks ?? parsed.songs ?? [];

      const songs: Song[] = [];
      for (const item of items) {
        const audioUrl = item.streamUrl ?? item.url ?? item.src;
        if (!audioUrl || !isHttpUrl(audioUrl)) continue;
        songs.push(
          buildSongFromAudioUrl(audioUrl, songs.length, {
            title: item.title ?? item.name,
            artist: item.artist ?? item.author,
            durationSec: item.durationSec ?? item.duration,
            hookStart: item.hookStart,
            hookEnd: item.hookEnd,
            artworkUrl: item.artworkUrl,
            language: item.language,
          })
        );
      }
      return songs.slice(0, 100);
    }

    // Parse M3U / M3U8 or plain line-delimited URLs
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const songs: Song[] = [];
    let pendingTitle: string | undefined;
    let pendingArtist: string | undefined;
    let pendingDur: number | undefined;

    for (const line of lines) {
      if (line.startsWith("#EXTINF:")) {
        const meta = line.slice(8);
        const commaIdx = meta.indexOf(",");
        if (commaIdx !== -1) {
          const sec = Number(meta.slice(0, commaIdx).trim());
          if (Number.isFinite(sec) && sec > 0) pendingDur = sec;
          const label = meta.slice(commaIdx + 1).trim();
          const dashParts = label.split(" - ");
          if (dashParts.length >= 2) {
            pendingArtist = dashParts[0].trim();
            pendingTitle = dashParts.slice(1).join(" - ").trim();
          } else if (label) {
            pendingTitle = label;
          }
        }
        continue;
      }
      if (line.startsWith("#")) continue;
      if (isHttpUrl(line)) {
        songs.push(
          buildSongFromAudioUrl(line, songs.length, {
            title: pendingTitle,
            artist: pendingArtist,
            durationSec: pendingDur,
          })
        );
      }
      pendingTitle = undefined;
      pendingArtist = undefined;
      pendingDur = undefined;
    }

    return songs.slice(0, 100);
  } catch {
    return [];
  }
}
