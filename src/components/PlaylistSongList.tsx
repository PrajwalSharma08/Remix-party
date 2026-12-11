"use client";

import React, { useMemo, useState } from "react";
import { loadAllCatalogs, loadLanguageCatalog } from "@/lib/catalog";
import { formatTime } from "@/lib/setlist";
import { LanguageId, Song } from "@/types/party";

interface PlaylistSongListProps {
  initialSongs: Song[];
  totalCount: number;
  language?: LanguageId;
  genre?: string;
  minEnergy?: number;
}

export function PlaylistSongList({
  initialSongs,
  totalCount,
  language,
  genre,
  minEnergy,
}: PlaylistSongListProps) {
  const [fullSongs, setFullSongs] = useState<Song[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(80);

  const sourceList = fullSongs ?? initialSongs;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q)
    );
  }, [query, sourceList]);

  const handleLoadAll = async () => {
    setLoading(true);
    const pool = language
      ? await loadLanguageCatalog(language)
      : await loadAllCatalogs();
    const matched = pool.filter((song) => {
      if (language && song.language !== language) return false;
      if (genre && !song.genres.includes(genre as Song["genres"][number]))
        return false;
      if (minEnergy && song.energy < minEnergy) return false;
      return true;
    });
    setFullSongs(matched.length > 0 ? matched : initialSongs);
    setVisibleLimit((v) => Math.max(v, 250));
    setLoading(false);
  };

  const displayed = filtered.slice(0, visibleLimit);

  return (
    <div className="mt-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-base text-white/55">
          {totalCount} songs in this list
        </p>
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!fullSongs && e.target.value.trim()) {
              void handleLoadAll();
            }
          }}
          placeholder="Filter songs or artists..."
          className="w-full rounded-2xl border-2 border-white/20 bg-transparent px-4 py-2.5 text-base text-white placeholder:text-white/35 focus:border-lime focus:outline-none sm:w-72"
        />
      </div>

      <ol className="border-t-2 border-white/10">
        {displayed.map((song, idx) => (
          <li
            key={song.id}
            className="flex items-center justify-between gap-4 border-b-2 border-white/10 py-4"
          >
            <div className="flex min-w-0 items-center gap-3 sm:gap-4">
              <span className="w-7 shrink-0 text-right text-sm font-semibold tabular-nums text-white/45 sm:w-10 sm:text-lg">
                {idx + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-2xl uppercase leading-none text-white sm:text-3xl">
                  {song.title}
                </p>
                <p className="mt-1 truncate text-sm text-white/55 sm:text-base">
                  {song.artist}
                </p>
              </div>
            </div>
            <span className="shrink-0 text-sm tabular-nums text-white/50">
              {formatTime(song.hookStart)}–{formatTime(song.hookEnd)}
            </span>
          </li>
        ))}
      </ol>

      {(filtered.length > visibleLimit || (!fullSongs && totalCount > initialSongs.length)) && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              if (!fullSongs) {
                void handleLoadAll();
              } else {
                setVisibleLimit((v) => v + 200);
              }
            }}
            className="rounded-full border-2 border-lime px-7 py-3 font-display text-2xl tracking-wide text-lime transition hover:bg-lime hover:text-ink disabled:opacity-50"
          >
            {loading
              ? "LOADING..."
              : `SHOW MORE SONGS (${Math.min(visibleLimit, totalCount)} / ${totalCount})`}
          </button>
        </div>
      )}
    </div>
  );
}
