export type LanguageId =
  | "hindi"
  | "punjabi"
  | "marathi"
  | "haryanvi"
  | "bhojpuri"
  | "tamil"
  | "telugu"
  | "gujarati"
  | "english"
  | "rajasthani"
  | "kannada"
  | "malayalam";

export type GenreId =
  | "dance"
  | "retro"
  | "romantic"
  | "sufi"
  | "desi-hiphop"
  | "party"
  | "wedding"
  | "pop"
  | "hiphop"
  | "edm";

export type NightEnergy = "bangers" | "warmup" | "peak" | "winddown";

export type CrowdSize = "small" | "medium" | "large";

export type ShaadiOccasionId =
  | "mehendi"
  | "haldi"
  | "sangeet"
  | "cocktail"
  | "baraat"
  | "afterparty";

export interface Song {
  id: string;
  youtubeId: string;
  title: string;
  artist: string;
  language: LanguageId;
  genres: GenreId[];
  energy: number; // 1..10
  durationSec: number;
  hookStart: number; // seconds
  hookEnd: number; // seconds
  localAudioUrl?: string;
  streamUrl?: string;
  artworkUrl?: string;
  source?: "youtube" | "audius" | "local";
}

export interface LanguageOption {
  id: LanguageId;
  label: string;
  genres: { id: GenreId; label: string }[];
}

export interface ShaadiOccasion {
  id: ShaadiOccasionId;
  label: string;
  subtitle: string;
  time: NightEnergy;
  target: number;
  accent: string;
  defaultLanguages: LanguageId[];
  kinds: Partial<Record<LanguageId, GenreId[]>>;
}

export interface PlaylistCollection {
  slug: string;
  title: string;
  subtitle: string;
  language?: LanguageId;
  genre?: GenreId;
  shaadi?: ShaadiOccasionId;
  minEnergy?: number;
}

export interface SavedSet {
  id: string;
  name: string;
  createdAt: string;
  languages: LanguageId[];
  energy: NightEnergy;
  crowd: CrowdSize;
  shaadiOccasion?: ShaadiOccasionId | null;
  songIds: string[];
  songs?: Song[];
}

export interface SongRequestEntry {
  id: string;
  text: string;
  createdAt: string;
  youtubeId?: string;
}
