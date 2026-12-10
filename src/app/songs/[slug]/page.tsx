import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BRAND } from "@/config/brand";
import { PLAYLISTS, getSongsForPlaylist } from "@/data/songs";
import { formatTime } from "@/lib/setlist";

export function generateStaticParams() {
  return PLAYLISTS.map((p) => ({ slug: p.slug }));
}

export default async function PlaylistDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const playlist = PLAYLISTS.find((p) => p.slug === slug);
  if (!playlist) notFound();

  const songs = getSongsForPlaylist(playlist);

  const query = new URLSearchParams();
  query.set("set", playlist.slug);
  if (playlist.language) query.set("lang", playlist.language);
  if (playlist.genre) query.set("kind", playlist.genre);
  if (playlist.shaadi) query.set("shaadi", playlist.shaadi);

  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <main className="mx-auto min-h-dvh max-w-4xl px-6 py-12 md:px-10">
        <header className="flex items-center justify-between font-display text-3xl tracking-wide">
          <Link href="/" className="text-lime transition hover:opacity-85">
            {BRAND.name}
          </Link>
          <Link
            href="/songs"
            className="text-2xl text-white/60 transition hover:text-white"
          >
            ALL LISTS
          </Link>
        </header>

        <h1 className="mt-10 font-display text-[48px] uppercase leading-[0.9] md:text-[clamp(56px,7vw,96px)]">
          {playlist.title}
        </h1>
        <p className="mt-4 text-lg text-white/70 md:text-xl">
          {playlist.subtitle}
        </p>

        <div className="mt-7">
          <Link
            href={`/?${query.toString()}`}
            className="inline-block rounded-3xl bg-lime px-8 py-4 font-display text-3xl tracking-wide text-ink transition hover:opacity-90"
          >
            PLAY THIS AS A SET →
          </Link>
        </div>

        <ol className="mt-10 border-t-2 border-white/10">
          {songs.map((song, idx) => (
            <li
              key={song.id}
              className="flex items-center justify-between gap-4 border-b-2 border-white/10 py-4"
            >
              <div className="flex min-w-0 items-center gap-4">
                <span className="w-7 text-right text-lg font-semibold tabular-nums text-white/45">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-display text-3xl uppercase leading-none text-white">
                    {song.title}
                  </p>
                  <p className="mt-1 truncate text-base text-white/55">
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
      </main>
    </div>
  );
}
