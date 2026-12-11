import fs from "node:fs";
import path from "node:path";
import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlaylistSongList } from "@/components/PlaylistSongList";
import { BRAND } from "@/config/brand";
import {
  LANGUAGES,
  PLAYLISTS,
  SONGS,
  getSongsForPlaylist,
} from "@/data/songs";
import { Song } from "@/types/party";

export function generateStaticParams() {
  return PLAYLISTS.map((p) => ({ slug: p.slug }));
}

function readServerCatalogForPlaylist(
  language?: Song["language"]
): Song[] {
  const dir = path.join(process.cwd(), "public", "catalog");
  const langs = language ? [language] : LANGUAGES.map((l) => l.id);
  const result: Song[] = [];

  for (const lang of langs) {
    try {
      const file = path.join(dir, `${lang}.json`);
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Song[];
        result.push(...parsed);
      }
    } catch {
      // Fallback below
    }
  }

  return result.length > 0 ? result : SONGS;
}

export default async function PlaylistDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const playlist = PLAYLISTS.find((p) => p.slug === slug);
  if (!playlist) notFound();

  const pool = readServerCatalogForPlaylist(playlist.language);
  const songs = getSongsForPlaylist(playlist, pool);
  const previewSongs = songs.slice(0, 120);

  const query = new URLSearchParams();
  query.set("set", playlist.slug);
  if (playlist.language) query.set("lang", playlist.language);
  if (playlist.genre) query.set("kind", playlist.genre);
  if (playlist.shaadi) query.set("shaadi", playlist.shaadi);

  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <main className="mx-auto min-h-dvh max-w-4xl px-4 py-8 sm:px-6 sm:py-12 md:px-10">
        <header className="flex items-center justify-between gap-2 font-display text-2xl tracking-wide sm:text-3xl">
          <Link href="/" className="text-lime transition hover:opacity-85">
            {BRAND.name}
          </Link>
          <Link
            href="/songs"
            className="text-lg text-white/60 transition hover:text-white sm:text-2xl"
          >
            ALL LISTS
          </Link>
        </header>

        <h1 className="mt-8 font-display text-[clamp(36px,9.5vw,96px)] uppercase leading-[0.9] sm:mt-10">
          {playlist.title}
        </h1>
        <p className="mt-3 text-base text-white/70 sm:mt-4 sm:text-lg md:text-xl">
          {playlist.subtitle}
        </p>

        <div className="mt-6 sm:mt-7">
          <Link
            href={`/?${query.toString()}`}
            className="inline-block rounded-2xl bg-lime px-6 py-3 font-display text-2xl tracking-wide text-ink transition hover:opacity-90 sm:rounded-3xl sm:px-8 sm:py-4 sm:text-3xl"
          >
            PLAY THIS AS A SET →
          </Link>
        </div>

        <PlaylistSongList
          initialSongs={previewSongs}
          totalCount={songs.length}
          language={playlist.language}
          genre={playlist.genre}
          minEnergy={playlist.minEnergy}
        />
      </main>
    </div>
  );
}
