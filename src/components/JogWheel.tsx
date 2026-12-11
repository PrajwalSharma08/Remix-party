"use client";

import React from "react";

interface JogWheelProps {
  youtubeId: string;
  artworkUrl?: string;
  source?: "youtube" | "audius" | "local";
  title: string;
  isLive: boolean;
  isPlaying: boolean;
  progressRatio: number; // 0..1
  deckSide: "A" | "B";
  onClick?: () => void;
}

export function JogWheel({
  youtubeId,
  artworkUrl,
  source,
  title,
  isLive,
  isPlaying,
  progressRatio,
  deckSide,
  onClick,
}: JogWheelProps) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progressRatio));
  const dashOffset = circumference * (1 - clamped);
  const accentColor =
    deckSide === "A" ? "var(--color-lime, #00e5ff)" : "var(--deck-b, #ff9f1c)";

  const thumbUrl =
    artworkUrl ??
    (youtubeId &&
    !youtubeId.startsWith("local-") &&
    !youtubeId.startsWith("audius-")
      ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
      : null);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Deck ${deckSide} jog wheel — ${title}`}
      className="group relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full focus:outline-none sm:h-24 sm:w-24 md:h-28 md:w-28"
    >
      {/* Progress LED Ring */}
      <svg
        viewBox="0 0 120 120"
        className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="4"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={accentColor}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            opacity: isLive ? 1 : 0.35,
            transition: "stroke-dashoffset 0.3s linear, opacity 0.3s",
          }}
        />
      </svg>

      {/* Platter Body */}
      <div
        className={`relative flex h-[82%] w-[82%] items-center justify-center rounded-full border border-white/15 shadow-inner ${
          isLive && isPlaying
            ? "vinyl-spin"
            : "vinyl-spin vinyl-spin-paused"
        }`}
        style={{
          background:
            "repeating-radial-gradient(circle at center, #0d111a 0px, #0d111a 3px, #161c2a 4px, #0b0e15 6px)",
        }}
      >
        <span
          aria-hidden="true"
          className="absolute top-1.5 h-2.5 w-1 rounded-full"
          style={{ backgroundColor: accentColor }}
        />

        <div className="relative h-10 w-10 overflow-hidden rounded-full border-2 border-white/25 bg-[#06080d] sm:h-12 sm:w-12">
          {thumbUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={thumbUrl}
              alt=""
              className="h-full w-full object-cover opacity-90"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center font-display text-xs text-white/75">
              {source === "audius" ? "DJ" : "MP3"}
            </div>
          )}
          <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40 bg-[#06080d]" />
        </div>
      </div>
    </button>
  );
}
