import React from "react";
import Link from "next/link";
import { BRAND } from "@/config/brand";
import { PLAYLISTS, getPlaylistSongCount } from "@/data/songs";

export const metadata = {
  title: `Party Song Lists — ${BRAND.displayName}`,
};

export default function SongsIndexPage() {
  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <main className="mx-auto min-h-dvh max-w-4xl px-4 py-8 sm:px-6 sm:py-12 md:px-10">
        <Link
          href="/"
          className="font-display text-2xl tracking-wide text-lime sm:text-3xl"
        >
          {BRAND.name}
        </Link>

        <h1 className="mt-8 font-display text-[clamp(36px,9.5vw,96px)] uppercase leading-[0.9] sm:mt-10">
          PARTY SONG LISTS
        </h1>

        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-white/70 md:text-xl">
          The songs {BRAND.displayName} plays, by language and mood. Every song
          is an official YouTube track, and {BRAND.displayName} starts each one
          at its best part. Pick a list and play it as a set.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {PLAYLISTS.map((pl) => {
            const count = getPlaylistSongCount(pl);
            return (
              <Link
                key={pl.slug}
                href={`/songs/${pl.slug}`}
                className="flex flex-col justify-between rounded-2xl border-2 border-white/15 p-6 transition hover:border-lime"
              >
                <span className="font-display text-3xl uppercase leading-none tracking-wide text-white">
                  {pl.title}
                </span>
                <span className="mt-2 text-base text-white/55">
                  {count} songs
                </span>
              </Link>
            );
          })}
        </div>

        <div className="mt-12">
          <Link
            href="/"
            className="inline-block rounded-3xl bg-lime px-8 py-4 font-display text-3xl tracking-wide text-ink transition hover:opacity-90"
          >
            BUILD YOUR SET →
          </Link>
        </div>
      </main>
    </div>
  );
}
