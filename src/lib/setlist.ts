import { SONGS } from "@/data/songs";
import {
  CrowdSize,
  GenreId,
  LanguageId,
  NightEnergy,
  ShaadiOccasionId,
  Song,
} from "@/types/party";

export interface SetlistParams {
  languages: LanguageId[];
  genresByLang: Partial<Record<LanguageId, GenreId[]>>;
  artists: string[];
  energy: NightEnergy;
  crowd: CrowdSize;
  shaadiOccasion?: ShaadiOccasionId | null;
  extraSongs?: Song[];
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function getWaveformBars(songId: string, count = 48): number[] {
  let seed = 0;
  for (let i = 0; i < songId.length; i++) {
    seed = (seed * 31 + songId.charCodeAt(i)) >>> 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const progress = i / count;
    // Slightly fuller waveform toward the middle hook zone
    const envelope = 0.48 + 0.52 * Math.sin(progress * Math.PI);
    const jitter = (seed % 100) / 100;
    const val = Math.max(0.18, Math.min(1, envelope * (0.45 + jitter * 0.55)));
    bars.push(Number(val.toFixed(2)));
  }
  return bars;
}

function targetEnergyForStep(
  energy: NightEnergy,
  crowd: CrowdSize,
  positionRatio: number
): number {
  const crowdBoost = crowd === "large" ? 0.8 : crowd === "small" ? -0.8 : 0;
  let base = 8;
  if (energy === "bangers") base = 9.2;
  else if (energy === "warmup") base = 5.2 + positionRatio * 3.5;
  else if (energy === "peak") base = 8.4;
  else if (energy === "winddown") base = 7.2 - positionRatio * 3.5;
  return Math.max(3, Math.min(10, base + crowdBoost));
}

export function generateSetlist(params: SetlistParams): Song[] {
  const pool = [...(params.extraSongs ?? []), ...SONGS];
  const langSet = new Set<LanguageId>(
    params.languages.length > 0 ? params.languages : ["hindi"]
  );
  const artistLower = params.artists.map((a) => a.toLowerCase());

  const scored = pool.map((song, idx) => {
    let score = 0;
    const inLang = langSet.has(song.language);
    if (inLang) score += 50;

    const pickedGenres = params.genresByLang[song.language] ?? [];
    if (inLang && pickedGenres.length > 0) {
      const hasGenre = song.genres.some((g) => pickedGenres.includes(g));
      if (hasGenre) score += 28;
    } else if (inLang) {
      score += 12;
    }

    if (artistLower.length > 0) {
      const songArtist = song.artist.toLowerCase();
      if (artistLower.some((a) => songArtist.includes(a))) {
        score += 42;
      }
    }

    if (params.shaadiOccasion === "baraat" || params.shaadiOccasion === "sangeet") {
      if (song.genres.includes("wedding") || song.genres.includes("dance")) {
        score += 14;
      }
    }

    // Small deterministic tie-breaker
    score += ((idx * 17) % 7) * 0.1;

    return { song, score };
  });

  // Sort high-priority matches first, then curve energy across the set
  scored.sort((a, b) => b.score - a.score);

  const uniqueSelected: Song[] = [];
  const remaining = [...scored];
  const targetCount = Math.min(30, pool.length);

  for (let pos = 0; pos < targetCount && remaining.length > 0; pos++) {
    const ratio = pos / Math.max(1, targetCount - 1);
    const wantedEnergy = targetEnergyForStep(params.energy, params.crowd, ratio);

    // Choose best among top window factoring in energy curve
    const windowSize = Math.min(8, remaining.length);
    let bestIdx = 0;
    let bestCombined = -Infinity;
    for (let i = 0; i < windowSize; i++) {
      const candidate = remaining[i];
      const energyDiff = Math.abs(candidate.song.energy - wantedEnergy);
      const combined = candidate.score - energyDiff * 3.2;
      if (combined > bestCombined) {
        bestCombined = combined;
        bestIdx = i;
      }
    }

    uniqueSelected.push(remaining[bestIdx].song);
    remaining.splice(bestIdx, 1);
  }

  return uniqueSelected;
}
