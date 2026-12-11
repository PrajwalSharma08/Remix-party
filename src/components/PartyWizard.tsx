"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { CloseSvg, InstagramSvg, MarigoldSvg } from "@/components/Icons";
import { LiveDjPlayer } from "@/components/LiveDjPlayer";
import { SetlistReview } from "@/components/SetlistReview";
import { ShaadiDecor } from "@/components/ShaadiDecor";
import { BRAND } from "@/config/brand";
import {
  CATALOG_META,
  FEATURED_ARTISTS,
  LANGUAGES,
  PLAYLISTS,
  SHAADI_OCCASIONS,
  SONGS,
  getSongsForPlaylist,
} from "@/data/songs";
import {
  loadRemoteAudioPlaylist,
  parseDirectAudioInput,
} from "@/lib/audioPlaylist";
import { buildAudiusPartySet } from "@/lib/audius";
import {
  getCachedCatalogSongs,
  loadAllCatalogs,
  loadLanguagesCatalog,
} from "@/lib/catalog";
import { formatTime, generateSetlist } from "@/lib/setlist";
import {
  EMPTY_HOOKS,
  EMPTY_SETS,
  EMPTY_SONGS,
  applyHookOverride,
  deleteSavedSet,
  getCustomSongs,
  getSavedSets,
  getTunedHooks,
  saveSet,
  subscribeStorage,
} from "@/lib/storage";
import {
  CrowdSize,
  GenreId,
  LanguageId,
  NightEnergy,
  SavedSet,
  ShaadiOccasionId,
  Song,
} from "@/types/party";

type ScreenMode = "wizard" | "queue" | "live" | "recap";

const ENERGY_CARDS: { id: NightEnergy; title: string; sub: string }[] = [
  { id: "bangers", title: "Only bangers", sub: "High energy only, no slow songs" },
  { id: "warmup", title: "Warming up", sub: "People arriving, building slowly" },
  { id: "peak", title: "Peak", sub: "Full room, dancefloor energy" },
  { id: "winddown", title: "Winding down", sub: "Late, easing off" },
];

const CROWD_CARDS: { id: CrowdSize; title: string; sub: string }[] = [
  { id: "small", title: "4–6", sub: "Music you can talk over" },
  { id: "medium", title: "10–20", sub: "A proper party" },
  { id: "large", title: "20+", sub: "A dancefloor" },
];

export interface PartyWizardProps {
  initialSetSlug?: string | null;
  initialLang?: string | null;
  initialKind?: string | null;
  initialShaadi?: string | null;
}

function subscribeUrlSearch(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

function getUrlSearchSnapshot() {
  return typeof window === "undefined" ? "" : window.location.search;
}

function buildInitialPresetFromSearch(search: string) {
  const params = new URLSearchParams(search);
  const initialSetSlug = params.get("set");
  const initialLang = params.get("lang");
  const initialKind = params.get("kind");
  const initialShaadi = params.get("shaadi");

  let screen: ScreenMode = "wizard";
  let shaadi = false;
  let occasion: ShaadiOccasionId | null = null;
  let energy: NightEnergy = "peak";
  let selectedLangs: LanguageId[] = [];
  let genresByLang: Partial<Record<LanguageId, GenreId[]>> = {};
  let queue: Song[] = [];

  if (initialShaadi) {
    const occ = SHAADI_OCCASIONS.find((o) => o.id === initialShaadi);
    if (occ) {
      shaadi = true;
      occasion = occ.id;
      energy = occ.time;
      selectedLangs = occ.defaultLanguages;
      genresByLang = occ.kinds;
    }
  }

  if (initialSetSlug) {
    const playlist = PLAYLISTS.find((p) => p.slug === initialSetSlug);
    if (playlist) {
      if (playlist.language) selectedLangs = [playlist.language];
      if (playlist.language && playlist.genre) {
        genresByLang = { [playlist.language]: [playlist.genre] };
      }
      queue = getSongsForPlaylist(playlist, SONGS).slice(0, 30);
      screen = "queue";
      return { screen, shaadi, occasion, energy, selectedLangs, genresByLang, queue };
    }
  }

  if (initialLang) {
    const langId = initialLang as LanguageId;
    const kindId = initialKind as GenreId | null;
    selectedLangs = [langId];
    genresByLang = kindId ? { [langId]: [kindId] } : {};
    queue = generateSetlist({
      languages: [langId],
      genresByLang,
      artists: [],
      energy: "peak",
      crowd: "medium",
    });
    screen = "queue";
  }

  return { screen, shaadi, occasion, energy, selectedLangs, genresByLang, queue };
}

export function PartyWizard() {
  const urlSearch = useSyncExternalStore(
    subscribeUrlSearch,
    getUrlSearchSnapshot,
    () => ""
  );
  const initial = useMemo(
    () => buildInitialPresetFromSearch(urlSearch),
    [urlSearch]
  );

  const [screenOverride, setScreenOverride] = useState<ScreenMode | null>(null);
  // Steps: -1 = Shaadi Occasion, 0 = Languages, 1 = Vibes, 2 = Artists, 3 = Energy, 4 = Crowd
  const [step, setStep] = useState<number>(0);

  const [shaadiOverride, setShaadiOverride] = useState<boolean | null>(null);
  const [occasionOverride, setOccasionOverride] =
    useState<ShaadiOccasionId | null | undefined>(undefined);
  const [burstKey, setBurstKey] = useState(0);

  const [selectedLangsOverride, setSelectedLangsOverride] = useState<
    LanguageId[] | null
  >(null);
  const [genresByLangOverride, setGenresByLangOverride] = useState<
    Partial<Record<LanguageId, GenreId[]>> | null
  >(null);
  const [selectedArtists, setSelectedArtists] = useState<string[]>([]);
  const [artistQuery, setArtistQuery] = useState("");
  const [showAllArtists, setShowAllArtists] = useState(false);

  const [energyOverride, setEnergyOverride] = useState<NightEnergy | null>(
    null
  );
  const [crowd, setCrowd] = useState<CrowdSize>("medium");

  const [queueOverride, setQueueOverride] = useState<Song[] | null>(null);

  const screen = screenOverride ?? initial.screen;
  const shaadi = shaadiOverride ?? initial.shaadi;
  const occasion =
    occasionOverride !== undefined ? occasionOverride : initial.occasion;
  const selectedLangs = selectedLangsOverride ?? initial.selectedLangs;
  const genresByLang = genresByLangOverride ?? initial.genresByLang;
  const energy = energyOverride ?? initial.energy;
  const queue = queueOverride ?? initial.queue;

  const setScreen = setScreenOverride;
  const setShaadi = setShaadiOverride;
  const setOccasion = setOccasionOverride;
  const setSelectedLangs = (
    updater: LanguageId[] | ((prev: LanguageId[]) => LanguageId[])
  ) => {
    setSelectedLangsOverride((prev) => {
      const base = prev ?? initial.selectedLangs;
      return typeof updater === "function" ? updater(base) : updater;
    });
  };
  const setGenresByLang = (
    updater:
      | Partial<Record<LanguageId, GenreId[]>>
      | ((
          prev: Partial<Record<LanguageId, GenreId[]>>
        ) => Partial<Record<LanguageId, GenreId[]>>)
  ) => {
    setGenresByLangOverride((prev) => {
      const base = prev ?? initial.genresByLang;
      return typeof updater === "function" ? updater(base) : updater;
    });
  };
  const setEnergy = setEnergyOverride;
  const setQueue = (updater: Song[] | ((prev: Song[]) => Song[])) => {
    setQueueOverride((prev) => {
      const base = prev ?? initial.queue;
      return typeof updater === "function" ? updater(base) : updater;
    });
  };
  const [playedHistory, setPlayedHistory] = useState<Song[]>([]);
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const [setSavedBanner, setSetSavedBanner] = useState(false);
  const [loadedCatalogSongs, setLoadedCatalogSongs] = useState<Song[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [sourceMode, setSourceMode] = useState<"audius" | "youtube">("audius");
  const [queueOrigin, setQueueOrigin] = useState<
    "wizard" | "local" | "url" | "saved"
  >("wizard");
  const [customUrlOpen, setCustomUrlOpen] = useState(false);
  const [customUrlText, setCustomUrlText] = useState("");
  const [customUrlLoading, setCustomUrlLoading] = useState(false);
  const [customUrlError, setCustomUrlError] = useState<string | null>(null);
  const bulkFileRef = useRef<HTMLInputElement | null>(null);

  // Hydrate full catalog or shared ?playlist= URL when deep-linked
  useEffect(() => {
    if (!urlSearch) return;
    let active = true;
    const params = new URLSearchParams(urlSearch);
    const playlistUrl = params.get("playlist");
    const setSlug = params.get("set");
    const langParam = params.get("lang") as LanguageId | null;
    const kindParam = params.get("kind") as GenreId | null;

    if (playlistUrl) {
      loadRemoteAudioPlaylist(playlistUrl).then((remoteSongs) => {
        if (!active || remoteSongs.length === 0) return;
        const hooks = getTunedHooks();
        setQueueOverride(remoteSongs.map((s) => applyHookOverride(s, hooks)));
        setScreenOverride("queue");
      });
      return () => {
        active = false;
      };
    }

    if (!setSlug && !langParam) return;

    const playlist = setSlug ? PLAYLISTS.find((p) => p.slug === setSlug) : null;
    const langsToLoad: LanguageId[] = playlist?.language
      ? [playlist.language]
      : langParam
        ? [langParam]
        : ["hindi", "punjabi"];

    loadLanguagesCatalog(langsToLoad).then((songs) => {
      if (!active || songs.length === 0) return;
      const hooks = getTunedHooks();
      const hydrated = songs.map((s) => applyHookOverride(s, hooks));
      setLoadedCatalogSongs(hydrated);
      if (playlist) {
        const matched = getSongsForPlaylist(playlist, hydrated);
        const generated = generateSetlist({
          languages: playlist.language ? [playlist.language] : langsToLoad,
          genresByLang:
            playlist.language && playlist.genre
              ? { [playlist.language]: [playlist.genre] }
              : {},
          artists: [],
          energy: playlist.shaadi === "baraat" ? "bangers" : "peak",
          crowd: "medium",
          extraSongs: matched,
        }).map((s) => applyHookOverride(s, hooks));
        setQueueOverride(generated);
      } else if (langParam) {
        const generated = generateSetlist({
          languages: [langParam],
          genresByLang: kindParam ? { [langParam]: [kindParam] } : {},
          artists: [],
          energy: "peak",
          crowd: "medium",
          extraSongs: hydrated,
        }).map((s) => applyHookOverride(s, hooks));
        setQueueOverride(generated);
      }
    });
    return () => {
      active = false;
    };
  }, [urlSearch]);

  const savedSets = useSyncExternalStore(
    subscribeStorage,
    getSavedSets,
    () => EMPTY_SETS
  );
  const customSongs = useSyncExternalStore(
    subscribeStorage,
    getCustomSongs,
    () => EMPTY_SONGS
  );
  const hookMap = useSyncExternalStore(
    subscribeStorage,
    getTunedHooks,
    () => EMPTY_HOOKS
  );

  const hydratedPool = useMemo(() => {
    const seen = new Set<string>();
    const combined: Song[] = [];
    for (const s of [...customSongs, ...loadedCatalogSongs, ...SONGS]) {
      if (!seen.has(s.youtubeId)) {
        seen.add(s.youtubeId);
        combined.push(applyHookOverride(s, hookMap));
      }
    }
    return combined;
  }, [customSongs, loadedCatalogSongs, hookMap]);

  const langCounts = useMemo(() => {
    const map: Partial<Record<LanguageId, number>> = {
      ...CATALOG_META.countsByLang,
    };
    for (const song of customSongs) {
      map[song.language] = (map[song.language] ?? 0) + 1;
    }
    return map;
  }, [customSongs]);

  const allArtists = useMemo(() => {
    const set = new Set<string>(FEATURED_ARTISTS);
    const noiseRe =
      /official|records|music|vevo|topic|studio|channel|production|remix|dj|club|ai|pop chart/i;
    for (const s of loadedCatalogSongs) {
      for (const part of s.artist.split(",")) {
        const clean = part.trim();
        if (
          clean.length >= 3 &&
          clean.length <= 26 &&
          !noiseRe.test(clean) &&
          set.size < 95
        ) {
          set.add(clean);
        }
      }
    }
    return Array.from(set);
  }, [loadedCatalogSongs]);

  const visibleArtists = useMemo(() => {
    const q = artistQuery.trim().toLowerCase();
    if (q) {
      return allArtists.filter((a) => a.toLowerCase().includes(q));
    }
    return showAllArtists ? allArtists : allArtists.slice(0, 28);
  }, [allArtists, artistQuery, showAllArtists]);

  const displayStepNumber = useMemo(() => {
    if (!shaadi) return step + 1;
    const mapping: Record<number, number> = {
      [-1]: 1,
      0: 2,
      1: 3,
      2: 4,
      4: 5,
    };
    return mapping[step] ?? 1;
  }, [shaadi, step]);

  const resetHome = () => {
    if (typeof window !== "undefined" && window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    setScreenOverride("wizard");
    setStep(0);
    setShaadiOverride(false);
    setOccasionOverride(null);
    setBurstKey(0);
    setSelectedLangsOverride([]);
    setGenresByLangOverride({});
    setQueueOverride([]);
    setSelectedArtists([]);
    setArtistQuery("");
    setShowAllArtists(false);
    setSourceMode("audius");
    setQueueOrigin("wizard");
    setCustomUrlOpen(false);
    setCustomUrlError(null);
  };

  const toggleLanguage = (id: LanguageId) => {
    setSelectedLangs((prev) =>
      prev.includes(id) ? prev.filter((l) => l !== id) : [...prev, id]
    );
  };

  const toggleGenre = (lang: LanguageId, genre: GenreId) => {
    setGenresByLang((prev) => {
      const current = prev[lang] ?? [];
      const next = current.includes(genre)
        ? current.filter((g) => g !== genre)
        : [...current, genre];
      return { ...prev, [lang]: next };
    });
  };

  const toggleArtist = (artist: string) => {
    setSelectedArtists((prev) =>
      prev.includes(artist)
        ? prev.filter((a) => a !== artist)
        : [...prev, artist]
    );
  };

  const buildAndOpenQueue = async (
    nextEnergy: NightEnergy,
    nextCrowd: CrowdSize
  ) => {
    setLoadingQueue(true);
    const langsToFetch: LanguageId[] =
      selectedLangs.length > 0 ? selectedLangs : ["hindi"];
    const hooks = getTunedHooks();

    if (sourceMode === "audius") {
      const limit = nextCrowd === "small" ? 18 : nextCrowd === "medium" ? 25 : 30;
      const audiusSet = await buildAudiusPartySet(langsToFetch, {
        artists: selectedArtists,
        genresByLang,
        limit,
      });
      if (audiusSet.length > 0) {
        setQueue(audiusSet.map((s) => applyHookOverride(s, hooks)));
        setQueueOrigin("wizard");
        setLoadingQueue(false);
        setScreen("queue");
        return;
      }
    }

    const catalogSongs = await loadLanguagesCatalog(langsToFetch);
    setLoadedCatalogSongs(catalogSongs);

    const customs = getCustomSongs();
    const generated = generateSetlist({
      languages: langsToFetch,
      genresByLang,
      artists: selectedArtists,
      energy: nextEnergy,
      crowd: nextCrowd,
      shaadiOccasion: occasion,
      extraSongs: [...customs, ...catalogSongs],
    }).map((s) => applyHookOverride(s, hooks));

    setQueue(generated);
    setQueueOrigin("wizard");
    setLoadingQueue(false);
    setScreen("queue");
  };

  const handleBulkLocalFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const localSongs: Song[] = files.slice(0, 60).map((file, idx) => {
      const url = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 58);
      return {
        id: `local-${Date.now()}-${idx}`,
        youtubeId: `local-${Date.now()}-${idx}`,
        title: cleanName || `Local Track ${idx + 1}`,
        artist: "Local Audio · Ad-Free",
        language: "hindi",
        genres: ["dance"],
        energy: 9,
        durationSec: 210,
        hookStart: 20,
        hookEnd: 82,
        localAudioUrl: url,
        source: "local",
      };
    });

    setQueue(localSongs);
    setQueueOrigin("local");
    setScreen("queue");
    e.target.value = "";
  };

  const handleLoadCustomAudioUrls = async () => {
    const trimmed = customUrlText.trim();
    if (!trimmed) {
      setCustomUrlError("Paste at least one direct .mp3 link or .json/.m3u playlist URL.");
      return;
    }

    setCustomUrlLoading(true);
    setCustomUrlError(null);
    const { directSongs, playlistUrls } = parseDirectAudioInput(trimmed);
    const remoteLists = await Promise.all(
      playlistUrls.map((u) => loadRemoteAudioPlaylist(u))
    );
    const combined = [...directSongs, ...remoteLists.flat()];
    setCustomUrlLoading(false);

    if (combined.length === 0) {
      setCustomUrlError(
        "No valid direct MP3/WAV/M4A links or JSON/M3U playlists found (YouTube links aren't ad-free direct audio)."
      );
      return;
    }

    setQueue(combined.slice(0, 80));
    setQueueOrigin("url");
    setCustomUrlOpen(false);
    setScreen("queue");
  };

  const handleSelectShaadiOccasion = (occId: ShaadiOccasionId) => {
    const occ = SHAADI_OCCASIONS.find((o) => o.id === occId);
    if (!occ) return;
    setOccasion(occ.id);
    setEnergy(occ.time);
    setBurstKey((k) => k + 1);
    const nextLangs =
      selectedLangs.length === 0 ? occ.defaultLanguages : selectedLangs;
    if (selectedLangs.length === 0) {
      setSelectedLangs(nextLangs);
    }
    setGenresByLang((prev) => ({ ...occ.kinds, ...prev }));
    loadLanguagesCatalog(nextLangs).then(setLoadedCatalogSongs);
    setStep(0);
  };

  const summaryPillLabel = useMemo(() => {
    const langText =
      selectedLangs.length > 0
        ? selectedLangs.map((l) => l.toUpperCase()).join(" + ")
        : "HINDI";
    const energyLabel =
      ENERGY_CARDS.find((e) => e.id === energy)?.title ?? "Peak";
    const crowdLabel =
      CROWD_CARDS.find((c) => c.id === crowd)?.title ?? "10–20";
    const occText = occasion ? `${occasion.toUpperCase()} · ` : "";
    return `${occText}${langText} · ${energyLabel} · ${crowdLabel}`;
  }, [selectedLangs, energy, crowd, occasion]);

  const handleSaveCurrentSet = () => {
    const langLabels = selectedLangs
      .map((l) => LANGUAGES.find((opt) => opt.id === l)?.label ?? l)
      .join(" + ");
    const name = occasion
      ? `${occasion.toUpperCase()} · ${langLabels || "Party"}`
      : `${langLabels || "Party"} Mix`;
    const activeList = playedHistory.length > 0 ? playedHistory : queue;
    const persistableSongs = activeList.filter((s) => !s.localAudioUrl);
    saveSet({
      id: `set-${Date.now()}`,
      name,
      createdAt: new Date().toISOString(),
      languages: selectedLangs.length > 0 ? selectedLangs : ["hindi"],
      energy,
      crowd,
      shaadiOccasion: occasion,
      songIds: activeList.map((s) => s.id),
      songs: persistableSongs.length > 0 ? persistableSongs : undefined,
    });
    setSetSavedBanner(true);
  };

  const handleLoadSavedSet = async (saved: SavedSet) => {
    const hooks = getTunedHooks();
    let restored: Song[] = [];

    if (saved.songs && saved.songs.length > 0) {
      restored = saved.songs.map((s) => applyHookOverride(s, hooks));
    } else {
      const allPool = await loadAllCatalogs();
      const combined = [...customSongs, ...allPool, ...getCachedCatalogSongs()];
      const map = new Map(combined.map((s) => [s.id, s]));
      restored = saved.songIds
        .map((id) => map.get(id))
        .filter((s): s is Song => Boolean(s))
        .map((s) => applyHookOverride(s, hooks));
    }

    setSelectedLangs(saved.languages);
    setEnergy(saved.energy);
    setCrowd(saved.crowd);
    if (saved.shaadiOccasion) {
      setShaadi(true);
      setOccasion(saved.shaadiOccasion);
    } else {
      setShaadi(false);
      setOccasion(null);
    }
    setQueue(restored.length > 0 ? restored : hydratedPool.slice(0, 20));
    setQueueOrigin("saved");
    setSavedDrawerOpen(false);
    setScreen("queue");
  };

  if (screen === "queue") {
    return (
      <>
        <ShaadiDecor on={shaadi} occasion={occasion} burstKey={burstKey} />
        <SetlistReview
          songs={queue}
          onChangeSongs={setQueue}
          onAddSongToTop={(song) => {
            setQueue((prev) => [song, ...prev]);
          }}
          onBack={() => {
            setScreen("wizard");
            setStep(queueOrigin === "wizard" ? 4 : 0);
          }}
          onExit={resetHome}
          onApprove={() => setScreen("live")}
        />
      </>
    );
  }

  if (screen === "live") {
    return (
      <>
        <ShaadiDecor on={shaadi} occasion={occasion} burstKey={0} calm />
        <LiveDjPlayer
          initialQueue={queue}
          summaryLabel={summaryPillLabel}
          onChangeAnswers={() => setScreen("queue")}
          onExitSet={(played) => {
            setPlayedHistory(played);
            setSetSavedBanner(false);
            setScreen("recap");
          }}
          onUpdateSongHooks={() => {
            // Persisted automatically via storage store
          }}
        />
      </>
    );
  }

  if (screen === "recap") {
    return (
      <div className="naux-root min-h-dvh overflow-x-hidden bg-ink font-sans text-white">
        <ShaadiDecor on={shaadi} occasion={occasion} burstKey={0} calm />
        <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-20 pt-6 sm:px-6 sm:pt-10 md:px-10">
          <header className="flex items-center justify-between gap-2 font-display text-2xl tracking-wide sm:text-3xl">
            <button
              type="button"
              onClick={resetHome}
              className="text-lime transition hover:opacity-85"
            >
              {BRAND.name}
            </button>
            <button
              type="button"
              onClick={resetHome}
              aria-label="Exit to home"
              className="flex h-10 min-w-10 items-center justify-center rounded-full border-2 border-white/30 text-white/75 transition hover:border-lime hover:text-lime sm:h-14 sm:min-w-14"
            >
              <CloseSvg className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
          </header>

          <div className="mt-8 grid gap-8 sm:mt-12 sm:gap-10 md:grid-cols-[1.3fr_0.9fr] md:items-start">
            <div className="min-w-0">
              <h1 className="font-display text-[clamp(36px,9vw,108px)] uppercase leading-[0.9]">
                THAT WAS THE SET
              </h1>
              <p className="mt-4 text-xl text-white/65">
                {playedHistory.length} song
                {playedHistory.length === 1 ? "" : "s"} played tonight.
              </p>

              {/* Save Set Box */}
              <div className="mt-8 rounded-3xl border-2 border-white/15 p-6">
                {setSavedBanner ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="font-display text-3xl uppercase text-lime">
                      SAVED TO THIS BROWSER ✓
                    </p>
                    <button
                      type="button"
                      onClick={resetHome}
                      className="rounded-2xl bg-lime px-6 py-3 font-display text-2xl text-ink"
                    >
                      PLAY ANOTHER SET →
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="font-display text-3xl uppercase">
                      SAVE THIS SET?
                    </p>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={handleSaveCurrentSet}
                        className="rounded-2xl bg-lime px-7 py-3 font-display text-2xl text-ink transition hover:opacity-90"
                      >
                        YES
                      </button>
                      <button
                        type="button"
                        onClick={resetHome}
                        className="rounded-2xl border-2 border-white/25 px-7 py-3 font-display text-2xl text-white/80 transition hover:border-lime hover:text-lime"
                      >
                        NO
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <ol className="mt-8 border-t-2 border-white/10">
                {playedHistory.map((s, idx) => (
                  <li
                    key={`${s.id}-${idx}`}
                    className="flex items-center justify-between gap-3 border-b-2 border-white/10 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                      <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-white/40 sm:text-base">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-xl uppercase text-white sm:text-2xl">
                          {s.title}
                        </p>
                        <p className="truncate text-xs text-white/55 sm:text-sm">
                          {s.artist}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-white/45 sm:text-sm">
                      {formatTime(s.hookStart)}–{formatTime(s.hookEnd)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="min-w-0 rounded-3xl border-2 border-lime/40 bg-lime/5 p-5 sm:p-7">
              <p className="font-display text-xl uppercase tracking-wider text-lime">
                GOT 2 MINUTES?
              </p>
              <h2 className="mt-2 font-display text-4xl uppercase leading-none text-white">
                HELP PICK THE BEST PART
              </h2>
              <p className="mt-3 text-base leading-relaxed text-white/65">
                {CATALOG_META.totalSongs} songs ready to tune. Drag the IN and
                OUT markers to the exact drop so the next party hits harder.
              </p>
              <Link
                href="/tune"
                className="mt-6 inline-block rounded-2xl bg-lime px-6 py-3 font-display text-2xl text-ink transition hover:opacity-90"
              >
                HELP TUNE SONGS →
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <ShaadiDecor on={shaadi} occasion={occasion} burstKey={burstKey} />

      <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-28 pt-6 sm:px-6 sm:pb-36 sm:pt-10 md:px-10 md:pb-44">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 font-display text-2xl tracking-wide sm:text-3xl">
          <button
            type="button"
            onClick={resetHome}
            aria-label={`${BRAND.displayName} home`}
            className="shrink-0 text-lime transition hover:opacity-85"
          >
            {BRAND.name}
          </button>

          <div className="flex items-center gap-3 sm:gap-5">
            {step === 0 && !shaadi && (
              <button
                type="button"
                onClick={() => setSavedDrawerOpen(true)}
                className="text-lg text-white/60 transition hover:text-white sm:text-2xl md:text-3xl"
              >
                SAVED SETS{savedSets.length > 0 ? ` (${savedSets.length})` : ""}
              </button>
            )}
            <span className="text-lg text-white/50 tabular-nums sm:text-2xl md:text-3xl">
              {displayStepNumber} / 5
            </span>
            {(step !== 0 || shaadi) && (
              <button
                type="button"
                onClick={resetHome}
                aria-label="Exit to home"
                className="flex h-10 min-w-10 items-center justify-center rounded-full border-2 border-white/30 text-white/75 transition hover:border-lime hover:text-lime sm:h-14 sm:min-w-14"
              >
                <CloseSvg className="h-5 w-5 sm:h-6 sm:w-6" />
              </button>
            )}
          </div>
        </header>

        {/* STEP -1: SHAADI FUNCTION SELECT */}
        {step === -1 && (
          <section className="mt-7 flex-1 sm:mt-10">
            <button
              type="button"
              onClick={() => {
                setShaadi(false);
                setOccasion(null);
                setStep(0);
              }}
              className="mb-3 font-display text-xl text-white/55 transition hover:text-white sm:mb-4 sm:text-2xl"
            >
              ← BACK
            </button>
            <h1 className="font-display text-[clamp(34px,9.5vw,120px)] uppercase leading-[0.9]">
              WHICH FUNCTION?
            </h1>
            <p className="mt-3 text-base text-white/70 sm:mt-4 sm:text-lg md:text-2xl">
              Shaadi mode. Pick what&apos;s happening right now.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:mt-8 md:grid-cols-3 md:gap-4">
              {SHAADI_OCCASIONS.map((occ, idx) => {
                const active = occasion === occ.id;
                return (
                  <button
                    key={occ.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectShaadiOccasion(occ.id)}
                    style={
                      {
                        "--i": idx,
                        "--occ": occ.accent,
                      } as React.CSSProperties
                    }
                    className={`pop-in occ-tile flex min-h-24 flex-col justify-between rounded-2xl border-4 p-4 text-left transition sm:min-h-32 sm:rounded-3xl sm:p-5 md:min-h-40 md:p-6 ${
                      active
                        ? "border-lime bg-lime text-ink"
                        : "border-white/20 text-white"
                    }`}
                  >
                    <span className="font-display text-2xl uppercase leading-none tracking-wide sm:text-3xl md:text-5xl">
                      {occ.label}
                    </span>
                    <span
                      className={`mt-2 text-xs sm:mt-3 sm:text-sm md:text-base ${
                        active ? "text-ink/80" : "text-white/65"
                      }`}
                    >
                      {occ.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* STEP 0: LANGUAGES */}
        {step === 0 && (
          <section className="mt-7 flex-1 sm:mt-10">
            {shaadi && (
              <button
                type="button"
                onClick={() => setStep(-1)}
                className="mb-3 font-display text-xl text-white/55 transition hover:text-white sm:mb-4 sm:text-2xl"
              >
                ← BACK
              </button>
            )}
            <h1 className="font-display text-[clamp(34px,9.5vw,120px)] uppercase leading-[0.9]">
              WHAT ARE WE PLAYING?
            </h1>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 sm:mt-5 sm:gap-4">
              <p className="text-base text-white/70 sm:text-lg md:text-2xl">
                {shaadi
                  ? "Pick every language the family wants."
                  : "Pick every language the room wants."}
              </p>

              {shaadi ? (
                <button
                  type="button"
                  onClick={() => setStep(-1)}
                  className="rounded-full border-2 border-lime/70 bg-lime/10 px-4 py-1.5 font-display text-base uppercase tracking-wide text-lime transition hover:bg-lime/20 sm:text-lg md:text-xl"
                >
                  {occasion ?? "SHAADI"} · CHANGE
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShaadi(true);
                    setOccasion(null);
                    setBurstKey((k) => k + 1);
                    setStep(-1);
                  }}
                  className="shaadi-cta flex items-center gap-2.5 rounded-full bg-[linear-gradient(90deg,#ffd166,#ffb703_45%,#fb8500)] px-4 py-2 font-display text-lg tracking-wide text-[#5c0a17] shadow-[0_0_32px_rgba(255,183,3,0.35)] transition hover:scale-[1.02] sm:gap-3 sm:px-5 sm:py-2.5 sm:text-xl md:px-6 md:text-2xl"
                >
                  <MarigoldSvg className="genda-turn h-5 w-5 shrink-0 sm:h-6 sm:w-6" />
                  <span>HAVING A SHAADI? →</span>
                </button>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-2.5">
              <button
                type="button"
                aria-pressed={sourceMode === "audius"}
                onClick={() => setSourceMode("audius")}
                className={`rounded-full border-2 px-3.5 py-1.5 font-display text-sm tracking-wide transition sm:px-4 sm:text-lg ${
                  sourceMode === "audius"
                    ? "border-emerald-400 bg-emerald-400 text-ink"
                    : "border-emerald-400/50 bg-emerald-400/10 text-emerald-300 hover:bg-emerald-400/20"
                }`}
              >
                ⚡ AD-FREE STREAMING (0 ADS)
              </button>
              <button
                type="button"
                onClick={() => bulkFileRef.current?.click()}
                className="rounded-full border-2 border-white/25 bg-white/5 px-3.5 py-1.5 font-display text-sm tracking-wide text-white/85 transition hover:border-lime hover:text-lime sm:px-4 sm:text-lg"
              >
                📁 LOCAL MP3s (0 ADS)
              </button>
              <button
                type="button"
                aria-expanded={customUrlOpen}
                onClick={() => {
                  setCustomUrlOpen((v) => !v);
                  setCustomUrlError(null);
                }}
                className={`rounded-full border-2 px-3.5 py-1.5 font-display text-sm tracking-wide transition sm:px-4 sm:text-lg ${
                  customUrlOpen
                    ? "border-lime bg-lime text-ink"
                    : "border-white/25 bg-white/5 text-white/85 hover:border-lime hover:text-lime"
                }`}
              >
                🔗 MP3 / PLAYLIST URL (0 ADS)
              </button>
              <button
                type="button"
                aria-pressed={sourceMode === "youtube"}
                onClick={() => setSourceMode("youtube")}
                className={`rounded-full border-2 px-3.5 py-1.5 font-display text-sm tracking-wide transition sm:px-4 sm:text-lg ${
                  sourceMode === "youtube"
                    ? "border-lime bg-lime text-ink"
                    : "border-white/15 text-white/55 hover:border-white/35 hover:text-white/80"
                }`}
              >
                ▶ YOUTUBE (OPTIONAL · {CATALOG_META.totalSongs})
              </button>
              <input
                ref={bulkFileRef}
                type="file"
                accept="audio/*"
                multiple
                className="hidden"
                onChange={handleBulkLocalFiles}
              />
            </div>

            {sourceMode === "audius" ? (
              <p className="mt-3 text-sm text-emerald-300/90">
                ⚡ Ad-Free DJ Mode (Default): streams full-length remixes, mashups
                &amp; EDM directly via Audius with zero ads on any phone or laptop
                + live 3-Band EQ.
              </p>
            ) : (
              <p className="mt-3 text-sm text-amber-300/85">
                YouTube Mode (Optional): includes {CATALOG_META.totalSongs}{" "}
                originals, but shows YouTube ads unless YouTube Premium is
                signed in on this browser.
              </p>
            )}

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {LANGUAGES.map((lang, idx) => {
                const pressed = selectedLangs.includes(lang.id);
                const count = langCounts[lang.id] ?? 0;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => toggleLanguage(lang.id)}
                    style={{ "--i": idx } as React.CSSProperties}
                    className={`pop-in flex min-h-28 flex-col justify-between rounded-3xl border-4 p-5 text-left transition md:min-h-36 md:p-6 ${
                      pressed
                        ? "border-lime bg-lime text-ink"
                        : "border-white/15 bg-transparent text-white hover:border-white/40"
                    }`}
                  >
                    <span className="font-display text-4xl uppercase leading-none tracking-wide md:text-5xl">
                      {lang.label}
                    </span>
                    <span
                      className={`mt-2 text-sm sm:text-base ${
                        pressed ? "text-ink/75" : "text-white/55"
                      }`}
                    >
                      {sourceMode === "audius"
                        ? "Ad-free remixes · 0 ads"
                        : `${count} songs ready`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* STEP 1: VIBES / GENRES */}
        {step === 1 && (
          <section className="mt-7 flex-1 sm:mt-10">
            <button
              type="button"
              onClick={() => setStep(0)}
              className="mb-3 font-display text-xl text-white/55 transition hover:text-white sm:mb-4 sm:text-2xl"
            >
              ← BACK
            </button>
            <h1 className="font-display text-[clamp(34px,9.5vw,120px)] uppercase leading-[0.9]">
              WHAT KIND?
            </h1>
            <p className="mt-3 text-base text-white/70 sm:mt-4 sm:text-lg md:text-2xl">
              Optional. Skip a language to take anything in it.
            </p>

            <div className="mt-6 space-y-6 sm:mt-8 sm:space-y-8">
              {selectedLangs.map((langId) => {
                const langOpt = LANGUAGES.find((l) => l.id === langId);
                if (!langOpt) return null;
                const picked = genresByLang[langId] ?? [];
                return (
                  <div key={langId}>
                    <h2 className="font-display text-2xl uppercase text-white/60 sm:text-3xl">
                      {langOpt.label}
                    </h2>
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                      {langOpt.genres.map((g, idx) => {
                        const active = picked.includes(g.id);
                        const readyCount =
                          CATALOG_META.countsByLangGenre[langId]?.[g.id] ??
                          hydratedPool.filter(
                            (s) =>
                              s.language === langId && s.genres.includes(g.id)
                          ).length;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleGenre(langId, g.id)}
                            style={{ "--i": idx } as React.CSSProperties}
                            className={`pop-in flex min-h-24 flex-col justify-between rounded-2xl border-4 p-4 text-left transition sm:min-h-28 sm:rounded-3xl sm:p-5 ${
                              active
                                ? "border-lime bg-lime text-ink"
                                : "border-white/15 text-white hover:border-white/40"
                            }`}
                          >
                            <span className="font-display text-2xl uppercase leading-none tracking-wide sm:text-3xl md:text-4xl">
                              {g.label}
                            </span>
                            <span
                              className={`mt-2 text-xs sm:text-sm ${
                                active ? "text-ink/75" : "text-white/55"
                              }`}
                            >
                              {sourceMode === "audius"
                                ? "Ad-free mix vibe"
                                : `${readyCount} ready`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* STEP 2: ARTISTS */}
        {step === 2 && (
          <section className="mt-7 flex-1 sm:mt-10">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="mb-3 font-display text-xl text-white/55 transition hover:text-white sm:mb-4 sm:text-2xl"
            >
              ← BACK
            </button>
            <h1 className="font-display text-[clamp(34px,9.5vw,120px)] uppercase leading-[0.9]">
              WHO&apos;S ON THE GUEST LIST?
            </h1>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 sm:mt-5 sm:gap-4">
              <p className="text-base text-white/70 sm:text-lg md:text-2xl">
                Optional. Pick the artists you love: most of the set will be
                theirs.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedArtists([]);
                  setStep(shaadi ? 4 : 3);
                }}
                className="rounded-full border-2 border-lime/70 bg-lime/10 px-4 py-1.5 font-display text-lg tracking-wide text-lime transition hover:bg-lime/20 sm:px-5 sm:py-2 sm:text-xl"
              >
                SKIP · SURPRISE ME →
              </button>
            </div>

            <div className="mt-5 sm:mt-6">
              <input
                value={artistQuery}
                onChange={(e) => setArtistQuery(e.target.value)}
                placeholder="Find any artist"
                className="w-full rounded-2xl border-2 border-white/20 bg-transparent px-4 py-2.5 text-base text-white placeholder:text-white/35 focus:border-lime focus:outline-none sm:px-5 sm:py-3 sm:text-lg md:max-w-md"
              />
            </div>

            <div className="mt-5 flex flex-wrap gap-2 sm:mt-6 md:gap-3">
              {visibleArtists.map((artist) => {
                const active = selectedArtists.includes(artist);
                return (
                  <button
                    key={artist}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleArtist(artist)}
                    className={`rounded-full border-2 px-4 py-1.5 font-display text-lg uppercase tracking-wide transition sm:px-5 sm:py-2 sm:text-xl md:text-2xl ${
                      active
                        ? "border-lime bg-lime text-ink"
                        : "border-white/20 text-white/85 hover:border-lime/70"
                    }`}
                  >
                    {artist}
                  </button>
                );
              })}
            </div>

            {!artistQuery.trim() && allArtists.length > 28 && (
              <button
                type="button"
                onClick={() => setShowAllArtists((v) => !v)}
                className="mt-6 rounded-full border-2 border-white/20 px-5 py-2 text-base text-white/65 transition hover:border-white/50 hover:text-white"
              >
                {showAllArtists
                  ? "Show fewer artists"
                  : `Show all ${allArtists.length} artists`}
              </button>
            )}
          </section>
        )}

        {/* STEP 3: NIGHT ENERGY */}
        {step === 3 && (
          <section className="mt-7 flex-1 sm:mt-10">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="mb-3 font-display text-xl text-white/55 transition hover:text-white sm:mb-4 sm:text-2xl"
            >
              ← BACK
            </button>
            <h1 className="font-display text-[clamp(34px,9.5vw,120px)] uppercase leading-[0.9]">
              WHERE IN THE NIGHT ARE WE?
            </h1>

            <div className="mt-6 grid gap-3 sm:mt-8 sm:gap-4 md:grid-cols-2">
              {ENERGY_CARDS.map((card, idx) => {
                const active = energy === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setEnergy(card.id);
                      setStep(4);
                    }}
                    style={{ "--i": idx } as React.CSSProperties}
                    className={`pop-in flex min-h-28 flex-col justify-between rounded-2xl border-4 p-5 text-left transition sm:min-h-36 sm:rounded-3xl sm:p-6 md:min-h-[clamp(160px,28vh,300px)] md:p-8 ${
                      active
                        ? "border-lime bg-lime text-ink"
                        : "border-white/15 text-white hover:border-lime"
                    }`}
                  >
                    <span className="font-display text-3xl uppercase leading-none tracking-wide sm:text-4xl md:text-6xl">
                      {card.title}
                    </span>
                    <span
                      className={`mt-2 text-base sm:mt-3 sm:text-lg md:text-xl ${
                        active ? "text-ink/80" : "text-white/60"
                      }`}
                    >
                      {card.sub}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* STEP 4: CROWD SIZE */}
        {step === 4 && (
          <section className="mt-7 flex-1 sm:mt-10">
            <button
              type="button"
              onClick={() => setStep(shaadi ? 2 : 3)}
              className="mb-3 font-display text-xl text-white/55 transition hover:text-white sm:mb-4 sm:text-2xl"
            >
              ← BACK
            </button>
            <h1 className="font-display text-[clamp(34px,9.5vw,120px)] uppercase leading-[0.9]">
              HOW MANY PEOPLE?
            </h1>
            {loadingQueue && (
              <p className="mt-3 font-display text-xl uppercase tracking-wide text-lime sm:text-2xl">
                {sourceMode === "audius"
                  ? "Fetching ad-free Audius tracks..."
                  : "Building tonight's set from the full library..."}
              </p>
            )}

            <div className="mt-6 grid gap-3 sm:mt-8 sm:gap-4 md:grid-cols-3">
              {CROWD_CARDS.map((card, idx) => {
                const active = crowd === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={loadingQueue}
                    aria-pressed={active}
                    onClick={() => {
                      setCrowd(card.id);
                      void buildAndOpenQueue(energy, card.id);
                    }}
                    style={{ "--i": idx } as React.CSSProperties}
                    className={`pop-in flex min-h-28 flex-col justify-between rounded-2xl border-4 p-5 text-left transition sm:min-h-36 sm:rounded-3xl sm:p-6 md:min-h-[clamp(180px,32vh,320px)] md:p-8 ${
                      active
                        ? "border-lime bg-lime text-ink"
                        : "border-white/15 text-white hover:border-lime"
                    }`}
                  >
                    <span className="font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl md:text-7xl">
                      {card.title}
                    </span>
                    <span
                      className={`mt-2 text-base sm:mt-3 sm:text-lg md:text-xl ${
                        active ? "text-ink/80" : "text-white/60"
                      }`}
                    >
                      {card.sub}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Footer on Step 0 */}
        {step === 0 && (
          <footer className="mt-16 border-t-2 border-white/10 pt-8 text-sm text-white/45 md:text-base">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>Streams ad-free via Audius · Local MP3s · Optional YouTube</span>
              <span>·</span>
              <Link href="/songs" className="transition hover:text-lime">
                Song lists
              </Link>
              <span>·</span>
              <Link href="/tune" className="transition hover:text-lime">
                Tune hooks
              </Link>
              <span>·</span>
              <Link href="/privacy" className="transition hover:text-lime">
                Privacy
              </Link>
              <span>·</span>
              <Link href="/terms" className="transition hover:text-lime">
                Terms
              </Link>
              <span>·</span>
              <Link href="/refunds" className="transition hover:text-lime">
                Payments
              </Link>
              <span>·</span>
              <Link href="/contact" className="transition hover:text-lime">
                Contact
              </Link>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-white/55">
              <span>Made by {BRAND.creatorName}</span>
              <span>·</span>
              <a
                href={BRAND.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-white/75 transition hover:text-lime"
              >
                <InstagramSvg className="h-4 w-4" />
                <span>{BRAND.creatorHandle}</span>
              </a>
              <span>·</span>
              <a
                href={`mailto:${BRAND.email}`}
                className="text-white/75 transition hover:text-lime"
              >
                {BRAND.email}
              </a>
            </div>
          </footer>
        )}
      </main>

      {/* Fixed Bottom NEXT Button on Steps 0, 1, 2 */}
      {(step === 0 || step === 1 || step === 2) && (
        <div
          className="fixed inset-x-0 bottom-0 z-20 flex justify-end px-4 pb-4 pt-8 sm:px-6 sm:pb-6 sm:pt-10 md:px-10 md:pb-8"
          style={{
            background:
              "linear-gradient(to top, var(--naux-shade) 68%, transparent)",
          }}
        >
          <button
            type="button"
            disabled={step === 0 && selectedLangs.length === 0}
            onClick={() => {
              if (step === 0) {
                loadLanguagesCatalog(selectedLangs).then(setLoadedCatalogSongs);
                setStep(1);
              } else if (step === 1) {
                setStep(2);
              } else if (step === 2) {
                setStep(shaadi ? 4 : 3);
              }
            }}
            className="h-16 w-full rounded-2xl bg-lime font-display text-3xl tracking-wide text-ink transition hover:scale-[1.01] active:scale-[0.99] disabled:bg-[var(--naux-off)] disabled:text-ink/70 sm:h-20 sm:rounded-3xl sm:text-4xl md:h-24 md:w-auto md:px-14 md:text-5xl"
          >
            NEXT →
          </button>
        </div>
      )}

      {/* MP3 / Playlist URL Importer Modal */}
      {customUrlOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/75 backdrop-blur-sm md:items-center md:p-6"
          onClick={() => setCustomUrlOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border-2 border-white/15 bg-ink p-6 md:rounded-[28px] md:p-8"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-display text-2xl uppercase tracking-wide text-lime md:text-3xl">
                LOAD AD-FREE MP3 LINKS OR JSON / M3U PLAYLIST
              </p>
              <button
                type="button"
                aria-label="Close MP3 URL modal"
                onClick={() => setCustomUrlOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white/25 text-xl text-white/70 hover:border-lime hover:text-lime"
              >
                ✕
              </button>
            </div>
            <p className="mt-2 text-sm text-white/65">
              Paste direct `.mp3`/`.m4a`/`.wav` URLs (one per line, or{" "}
              <span className="font-mono text-white/80">
                Song Title | https://.../song.mp3
              </span>
              ) or a hosted `.json` / `.m3u` playlist URL. You can also share{" "}
              <span className="font-mono text-white/80">
                ?playlist=https://.../party.json
              </span>{" "}
              directly.
            </p>
            <textarea
              rows={5}
              value={customUrlText}
              onChange={(e) => {
                setCustomUrlText(e.target.value);
                if (customUrlError) setCustomUrlError(null);
              }}
              placeholder={`https://example.com/party-playlist.json\nor\nTauba Tauba | https://cdn.example.com/tauba-tauba.mp3`}
              className="mt-4 w-full rounded-2xl border-2 border-white/20 bg-white/[0.03] px-4 py-3 font-mono text-sm text-white placeholder:text-white/30 focus:border-lime focus:outline-none"
            />
            {customUrlError && (
              <p className="mt-2 text-sm text-amber-300">{customUrlError}</p>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-white/45">
                0 ads on every phone &amp; laptop · Full 3-Band EQ enabled
              </span>
              <button
                type="button"
                disabled={customUrlLoading}
                onClick={() => void handleLoadCustomAudioUrls()}
                className="rounded-2xl bg-emerald-400 px-6 py-3 font-display text-2xl tracking-wide text-ink transition hover:opacity-90 disabled:opacity-45"
              >
                {customUrlLoading ? "LOADING…" : "LOAD AD-FREE SET →"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Sets Modal */}
      {savedDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/70 backdrop-blur-sm md:items-center md:p-6"
          onClick={() => setSavedDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border-2 border-white/15 bg-ink md:rounded-[28px]"
          >
            <div className="flex items-center justify-between px-6 pt-5 md:px-8">
              <p className="font-display text-3xl uppercase tracking-wide md:text-4xl">
                SAVED SETS
              </p>
              <button
                type="button"
                onClick={() => setSavedDrawerOpen(false)}
                aria-label="Close saved sets"
                className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/25 text-xl text-white/70 hover:border-lime hover:text-lime"
              >
                ✕
              </button>
            </div>
            <div className="naux-scroll mt-4 min-h-0 flex-1 overflow-y-auto px-6 pb-6 md:px-8">
              {savedSets.length === 0 ? (
                <p className="py-8 text-lg text-white/55">
                  No saved sets yet. Play a set and choose YES when asked to
                  save it.
                </p>
              ) : (
                <ul className="space-y-3">
                  {savedSets.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-4 rounded-2xl border-2 border-white/15 p-4 transition hover:border-lime/70"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadSavedSet(s)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate font-display text-2xl uppercase text-white">
                          {s.name}
                        </p>
                        <p className="mt-1 text-sm text-white/55">
                          {s.songIds.length} songs ·{" "}
                          {new Date(s.createdAt).toLocaleDateString()}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSavedSet(s.id)}
                        aria-label={`Delete ${s.name}`}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 text-white/60 hover:border-lime hover:text-lime"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
