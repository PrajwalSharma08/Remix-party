"use client";

import React, { useState } from "react";
import { CloseSvg } from "@/components/Icons";
import { BRAND } from "@/config/brand";
import { buildSongFromAudioUrl, isDirectAudioUrl } from "@/lib/audioPlaylist";
import { searchAudiusTracks } from "@/lib/audius";
import { formatTime } from "@/lib/setlist";
import { addCustomSong, addSongRequest, extractYouTubeId } from "@/lib/storage";
import { Song } from "@/types/party";

interface SetlistReviewProps {
  songs: Song[];
  onChangeSongs: (next: Song[]) => void;
  onAddSongToTop: (song: Song) => void;
  onBack: () => void;
  onExit: () => void;
  onApprove: () => void;
}

export function SetlistReview({
  songs,
  onChangeSongs,
  onAddSongToTop,
  onBack,
  onExit,
  onApprove,
}: SetlistReviewProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestText, setRequestText] = useState("");
  const [requestStatus, setRequestStatus] = useState<
    "idle" | "sending" | "done" | "error"
  >("idle");
  const [addedLiveNote, setAddedLiveNote] = useState<string | null>(null);

  const hasDirectAudio = songs.some((s) =>
    Boolean(s.localAudioUrl || s.streamUrl)
  );
  const allDirectAudio =
    songs.length > 0 && songs.every((s) => Boolean(s.localAudioUrl || s.streamUrl));

  const handleRemove = (id: string) => {
    onChangeSongs(songs.filter((s) => s.id !== id));
  };

  const handleDrop = (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx) {
      setDragIdx(null);
      setOverIdx(null);
      return;
    }
    const next = [...songs];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(targetIdx, 0, moved);
    onChangeSongs(next);
    setDragIdx(null);
    setOverIdx(null);
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = requestText.trim();
    if (!trimmed) return;
    setRequestStatus("sending");
    setAddedLiveNote(null);

    try {
      if (isDirectAudioUrl(trimmed)) {
        const directSong = buildSongFromAudioUrl(trimmed, 0);
        addCustomSong(directSong);
        onAddSongToTop(directSong);
        setAddedLiveNote(
          `Added ad-free audio "${directSong.title}" right to the top of tonight's set.`
        );
        setRequestStatus("done");
        setRequestText("");
        return;
      }

      const ytId = extractYouTubeId(trimmed);
      if (ytId) {
        let title = "Custom Party Track";
        let artist = "YouTube Queue";
        try {
          const res = await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`
          );
          if (res.ok) {
            const data = (await res.json()) as {
              title?: string;
              author_name?: string;
            };
            if (data.title) title = data.title.slice(0, 60);
            if (data.author_name) artist = data.author_name;
          }
        } catch {
          // Fallback to generic title
        }
        const newSong: Song = {
          id: `custom-${ytId}-${Date.now()}`,
          youtubeId: ytId,
          title,
          artist,
          language: "hindi",
          genres: ["dance"],
          energy: 8,
          durationSec: 210,
          hookStart: 30,
          hookEnd: 95,
          source: "youtube",
        };
        addCustomSong(newSong);
        addSongRequest(trimmed, ytId);
        onAddSongToTop(newSong);
        setAddedLiveNote(`Added "${title}" right to the top of tonight's set.`);
      } else if (allDirectAudio) {
        const hits = await searchAudiusTracks(trimmed);
        if (hits.length > 0) {
          onAddSongToTop(hits[0]);
          setAddedLiveNote(
            `Added ad-free Audius track "${hits[0].title}" to the top of tonight's set.`
          );
        } else {
          addSongRequest(trimmed);
        }
      } else {
        addSongRequest(trimmed);
      }
      setRequestStatus("done");
      setRequestText("");
    } catch {
      setRequestStatus("error");
    }
  };

  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6 pb-36 pt-10 md:px-10 md:pb-44">
        {/* Top bar */}
        <header className="flex items-center justify-between font-display text-3xl tracking-wide">
          <button
            type="button"
            onClick={onExit}
            aria-label={`${BRAND.displayName} home`}
            className="text-lime transition hover:opacity-85"
          >
            {BRAND.name}
          </button>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBack}
              className="text-xl text-white/60 transition hover:text-white md:text-2xl"
            >
              ← CHANGE ANSWERS
            </button>
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit to home"
              className="flex h-14 min-w-14 items-center justify-center rounded-full border-2 border-white/30 text-white/75 transition hover:border-lime hover:text-lime"
            >
              <CloseSvg className="h-6 w-6" />
            </button>
          </div>
        </header>

        {/* Heading & Missing song expander */}
        <div className="mt-10">
          <h1 className="font-display text-[44px] uppercase leading-[0.9] md:text-[clamp(56px,8vw,120px)]">
            TONIGHT&apos;S SET
          </h1>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <p className="text-lg text-white/70 md:text-xl">
              The first {songs.length} songs · more keep coming all night, same
              vibe
            </p>
            <button
              type="button"
              onClick={() => {
                setRequestOpen((v) => !v);
                setRequestStatus("idle");
                setAddedLiveNote(null);
              }}
              className="shrink-0 whitespace-nowrap rounded-full border-2 border-lime/70 bg-lime/10 px-4 py-1.5 text-base text-lime transition hover:bg-lime/20 md:ml-auto md:text-lg"
            >
              ＋ Missing a song? Request it
            </button>
          </div>

          {requestOpen && (
            <form
              onSubmit={handleSendRequest}
              className="flex w-full max-w-2xl basis-full flex-col gap-3 pt-4"
            >
              <label htmlFor="naux-request" className="text-xl text-white/70">
                Type a song or remix to add via Ad-Free Search, or paste a direct
                MP3 / YouTube link.
              </label>
              <div className="flex gap-3">
                <input
                  id="naux-request"
                  maxLength={240}
                  value={requestText}
                  onChange={(e) => {
                    setRequestText(e.target.value);
                    if (requestStatus !== "idle") setRequestStatus("idle");
                  }}
                  placeholder="e.g. Tauba Tauba remix, or https://.../song.mp3"
                  className="h-16 flex-1 rounded-2xl border-2 border-white/25 bg-transparent px-5 text-xl text-white placeholder:text-white/30 focus:border-lime focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!requestText.trim() || requestStatus === "sending"}
                  className="h-16 rounded-2xl bg-lime px-7 font-display text-3xl text-ink transition hover:opacity-90 disabled:opacity-40"
                >
                  {requestStatus === "sending" ? "…" : "SEND"}
                </button>
              </div>
              {requestStatus === "done" && (
                <p className="text-xl text-lime">
                  {addedLiveNote ??
                    "Got it. Saved to your requests for this session."}
                </p>
              )}
              {requestStatus === "error" && (
                <p className="text-lg text-white/60">
                  Couldn&apos;t send that. Try again in a moment.
                </p>
              )}
            </form>
          )}

          <p
            className={`mt-3 text-sm md:text-base ${
              allDirectAudio ? "text-emerald-300/90" : "text-white/45"
            }`}
          >
            {allDirectAudio
              ? "⚡ Ad-Free DJ Mode (0 Ads): streams directly on any phone or laptop with live 3-Band EQ."
              : hasDirectAudio
                ? "⚡ Mixed Set: Audius / MP3 tracks play with 0 ads + live 3-Band EQ; optional YouTube tracks use embed player."
                : "YouTube Mode (Optional): shows ads unless YouTube Premium is signed in. Switch to Ad-Free Streaming or MP3s on home for 0 ads."}
          </p>
        </div>

        {/* Track List */}
        {songs.length === 0 ? (
          <div className="mt-12 rounded-3xl border-2 border-white/15 p-8 text-center">
            <p className="font-display text-3xl uppercase text-white/70">
              No tracks left in this set
            </p>
            <button
              type="button"
              onClick={onBack}
              className="mt-4 rounded-full border-2 border-lime px-6 py-2 font-display text-xl text-lime transition hover:bg-lime hover:text-ink"
            >
              ← CHANGE ANSWERS
            </button>
          </div>
        ) : (
          <ol className="mt-8 border-t-2 border-white/10">
            {songs.map((song, idx) => (
              <li
                key={`${song.id}-${idx}`}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (overIdx !== idx) setOverIdx(idx);
                }}
                onDrop={() => handleDrop(idx)}
                onDragEnd={() => {
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className={`flex items-center gap-3 border-b-2 py-3 transition md:gap-5 ${
                  overIdx === idx && dragIdx !== idx
                    ? "border-lime bg-lime/5"
                    : "border-white/10"
                }`}
              >
                <button
                  type="button"
                  aria-label={`Reorder ${song.title}`}
                  title="Drag to reorder"
                  className="cursor-grab px-1 text-xl text-white/35 transition hover:text-white active:cursor-grabbing"
                >
                  ⋮⋮
                </button>

                <span className="w-7 text-right text-lg font-semibold tabular-nums text-white/45">
                  {idx + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <p className="truncate font-display text-[28px] uppercase leading-none tracking-wide text-white md:text-3xl">
                      {song.title}
                    </p>
                    {(song.source === "audius" || song.source === "local") && (
                      <span className="shrink-0 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        {song.source === "audius" ? "AUDIUS · 0 ADS" : "MP3 · 0 ADS"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-sm text-white/55 md:text-base">
                    {song.artist}
                  </p>
                </div>

                {/* 10-bar ascending energy meter */}
                <div
                  role="meter"
                  aria-valuenow={song.energy}
                  aria-valuemin={1}
                  aria-valuemax={10}
                  aria-label={`Energy ${song.energy} of 10`}
                  title={`Energy ${song.energy}/10`}
                  className="hidden shrink-0 items-end gap-[3px] sm:flex"
                >
                  {Array.from({ length: 10 }, (_, bIdx) => {
                    const level = bIdx + 1;
                    const active = level <= song.energy;
                    return (
                      <span
                        key={level}
                        className={`w-1 rounded-full ${
                          active ? "bg-lime" : "bg-white/15"
                        }`}
                        style={{ height: `${8 + bIdx * 3}px` }}
                      />
                    );
                  })}
                </div>

                <span className="hidden text-base tabular-nums text-white/55 sm:block">
                  {formatTime(song.hookStart)}–{formatTime(song.hookEnd)}
                </span>

                <button
                  type="button"
                  onClick={() => handleRemove(song.id)}
                  aria-label={`Remove ${song.title}`}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-white/25 text-xl text-white/70 transition hover:border-lime hover:text-lime md:h-14 md:w-14"
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
      </main>

      {/* Fixed Bottom CTA */}
      <div
        className="fixed inset-x-0 bottom-0 z-20 flex justify-end px-6 pb-6 pt-10 md:px-10 md:pb-8"
        style={{
          background:
            "linear-gradient(to top, var(--naux-shade) 68%, transparent)",
        }}
      >
        <button
          type="button"
          disabled={songs.length === 0}
          onClick={onApprove}
          className="h-20 w-full rounded-3xl bg-lime font-display text-4xl tracking-wide text-ink transition hover:scale-[1.01] active:scale-[0.99] disabled:bg-[var(--naux-off)] disabled:text-ink/70 md:h-24 md:w-auto md:px-14 md:text-5xl"
        >
          APPROVE &amp; PLAY
        </button>
      </div>
    </div>
  );
}
