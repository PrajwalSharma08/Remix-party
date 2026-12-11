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

  const handleMoveUp = (idx: number) => {
    if (idx <= 0 || idx >= songs.length) return;
    const next = [...songs];
    const [picked] = next.splice(idx, 1);
    next.splice(idx - 1, 0, picked);
    onChangeSongs(next);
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
      <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-28 pt-6 sm:px-6 sm:pb-36 sm:pt-10 md:px-10 md:pb-44">
        {/* Top bar */}
        <header className="flex items-center justify-between gap-2 font-display text-2xl tracking-wide sm:text-3xl">
          <button
            type="button"
            onClick={onExit}
            aria-label={`${BRAND.displayName} home`}
            className="shrink-0 text-lime transition hover:opacity-85"
          >
            {BRAND.name}
          </button>

          <div className="flex items-center gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={onBack}
              className="text-base text-white/60 transition hover:text-white sm:text-xl md:text-2xl"
            >
              ← EDIT SET
            </button>
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit to home"
              className="flex h-10 min-w-10 items-center justify-center rounded-full border-2 border-white/30 text-white/75 transition hover:border-lime hover:text-lime sm:h-14 sm:min-w-14"
            >
              <CloseSvg className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
          </div>
        </header>

        {/* Heading & Missing song expander */}
        <div className="mt-7 sm:mt-10">
          <h1 className="font-display text-[clamp(36px,9.5vw,120px)] uppercase leading-[0.9]">
            TONIGHT&apos;S SET
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-3 sm:mt-5 sm:gap-4">
            <p className="text-base text-white/70 sm:text-lg md:text-xl">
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
              className="shrink-0 whitespace-nowrap rounded-full border-2 border-lime/70 bg-lime/10 px-3.5 py-1.5 text-sm text-lime transition hover:bg-lime/20 sm:px-4 sm:text-base md:ml-auto md:text-lg"
            >
              ＋ Missing a song? Request it
            </button>
          </div>

          {requestOpen && (
            <form
              onSubmit={handleSendRequest}
              className="flex w-full max-w-2xl basis-full flex-col gap-3 pt-4"
            >
              <label
                htmlFor="naux-request"
                className="text-base text-white/70 sm:text-xl"
              >
                Type a song or remix to add via Ad-Free Search, or paste a direct
                MP3 / YouTube link.
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-3">
                <input
                  id="naux-request"
                  maxLength={240}
                  value={requestText}
                  onChange={(e) => {
                    setRequestText(e.target.value);
                    if (requestStatus !== "idle") setRequestStatus("idle");
                  }}
                  placeholder="e.g. Tauba Tauba remix, or https://.../song.mp3"
                  className="h-12 flex-1 rounded-2xl border-2 border-white/25 bg-transparent px-4 text-base text-white placeholder:text-white/30 focus:border-lime focus:outline-none sm:h-16 sm:px-5 sm:text-xl"
                />
                <button
                  type="submit"
                  disabled={!requestText.trim() || requestStatus === "sending"}
                  className="h-12 rounded-2xl bg-lime px-6 font-display text-2xl text-ink transition hover:opacity-90 disabled:opacity-40 sm:h-16 sm:px-7 sm:text-3xl"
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
                  className="hidden cursor-grab px-1 text-xl text-white/35 transition hover:text-white active:cursor-grabbing sm:inline-block"
                >
                  ⋮⋮
                </button>
                {idx > 0 && (
                  <button
                    type="button"
                    onClick={() => handleMoveUp(idx)}
                    aria-label={`Move ${song.title} up`}
                    title="Move up"
                    className="flex h-9 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 text-sm text-white/60 transition hover:border-lime hover:text-lime sm:hidden"
                  >
                    ↑
                  </button>
                )}

                <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-white/45 sm:w-7 sm:text-lg">
                  {idx + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-display text-2xl uppercase leading-none tracking-wide text-white sm:text-[28px] md:text-3xl">
                      {song.title}
                    </p>
                    {(song.source === "audius" || song.source === "local") && (
                      <span className="shrink-0 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 sm:px-2 sm:text-[10px]">
                        {song.source === "audius" ? "0 ADS" : "MP3 · 0 ADS"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs text-white/55 sm:text-sm md:text-base">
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
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-white/25 text-lg text-white/70 transition hover:border-lime hover:text-lime sm:h-12 sm:w-12 sm:rounded-2xl sm:text-xl md:h-14 md:w-14"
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
        className="fixed inset-x-0 bottom-0 z-20 flex justify-end px-4 pb-4 pt-8 sm:px-6 sm:pb-6 sm:pt-10 md:px-10 md:pb-8"
        style={{
          background:
            "linear-gradient(to top, var(--naux-shade) 68%, transparent)",
        }}
      >
        <button
          type="button"
          disabled={songs.length === 0}
          onClick={onApprove}
          className="h-16 w-full rounded-2xl bg-lime font-display text-3xl tracking-wide text-ink transition hover:scale-[1.01] active:scale-[0.99] disabled:bg-[var(--naux-off)] disabled:text-ink/70 sm:h-20 sm:rounded-3xl sm:text-4xl md:h-24 md:w-auto md:px-14 md:text-5xl"
        >
          APPROVE &amp; PLAY
        </button>
      </div>
    </div>
  );
}
