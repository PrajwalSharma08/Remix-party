"use client";

import React, { useMemo, useRef, useState } from "react";
import { formatTime, getWaveformBars } from "@/lib/setlist";

interface WaveformBarProps {
  songId: string;
  durationSec: number;
  hookStart: number;
  hookEnd: number;
  currentTime?: number;
  onChangeHook: (hookStart: number, hookEnd: number) => void;
  onSeek?: (seconds: number) => void;
  showHint?: boolean;
  compact?: boolean;
}

export function WaveformBar({
  songId,
  durationSec,
  hookStart,
  hookEnd,
  currentTime = 0,
  onChangeHook,
  onSeek,
  showHint = false,
  compact = false,
}: WaveformBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<"in" | "out" | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  const bars = useMemo(() => getWaveformBars(songId, 52), [songId]);

  const safeDuration = Math.max(30, durationSec);
  const startPct = Math.max(0, Math.min(92, (hookStart / safeDuration) * 100));
  const endPct = Math.max(
    startPct + 5,
    Math.min(100, (hookEnd / safeDuration) * 100)
  );
  const playPct = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  const clientXToSeconds = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return hookStart;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * safeDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const sec = clientXToSeconds(e.clientX);
    if (dragging === "in") {
      const clampedStart = Math.max(0, Math.min(sec, hookEnd - 12));
      onChangeHook(clampedStart, hookEnd);
    } else {
      const clampedEnd = Math.min(safeDuration, Math.max(sec, hookStart + 12));
      onChangeHook(hookStart, clampedEnd);
    }
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragging || !onSeek) return;
    const sec = clientXToSeconds(e.clientX);
    onSeek(sec);
  };

  return (
    <div className="w-full select-none">
      <div
        ref={trackRef}
        onClick={handleTrackClick}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerCancel={() => setDragging(null)}
        onPointerLeave={() => {
          if (dragging) setDragging(null);
        }}
        className={`relative flex w-full cursor-pointer items-center gap-[3px] md:gap-[4px] ${
          compact ? "h-20" : "h-[clamp(56px,11vh,150px)]"
        }`}
      >
        {/* Bars */}
        {bars.map((heightRatio, idx) => {
          const barPct = ((idx + 0.5) / bars.length) * 100;
          const insideHook = barPct >= startPct && barPct <= endPct;
          const played = currentTime > 0 && barPct <= playPct;

          return (
            <div
              key={idx}
              className="flex h-full flex-1 items-center justify-center"
            >
              <span
                className={`block w-full rounded-full transition-colors duration-150 ${
                  played && insideHook
                    ? "bg-lime"
                    : insideHook
                      ? "bg-white/70"
                      : "bg-white/12"
                }`}
                style={{ height: `${Math.round(heightRatio * 100)}%` }}
              />
            </div>
          );
        })}

        {/* Playhead hairline */}
        {currentTime > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-[2px] bg-white/80"
            style={{ left: `${playPct}%` }}
          />
        )}

        {/* IN Cut Handle */}
        <button
          type="button"
          aria-label={`Hook start ${formatTime(hookStart)}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragging("in");
            setHasInteracted(true);
          }}
          className={`group absolute inset-y-0 z-10 flex w-6 -translate-x-1/2 cursor-ew-resize items-center justify-center touch-none ${
            showHint && !hasInteracted ? "drag-hint-ring rounded-full" : ""
          }`}
          style={{ left: `${startPct}%` }}
        >
          <span className="h-full w-[3px] rounded-full bg-lime shadow-[0_0_14px_var(--naux-glow-mid)]" />
          <span className="absolute -top-6 rounded bg-ink/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-lime">
            IN {formatTime(hookStart)}
          </span>
        </button>

        {/* OUT Cut Handle */}
        <button
          type="button"
          aria-label={`Hook end ${formatTime(hookEnd)}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragging("out");
            setHasInteracted(true);
          }}
          className="group absolute inset-y-0 z-10 flex w-6 -translate-x-1/2 cursor-ew-resize items-center justify-center touch-none"
          style={{ left: `${endPct}%` }}
        >
          <span className="h-full w-[3px] rounded-full bg-lime shadow-[0_0_14px_var(--naux-glow-mid)]" />
          <span className="absolute -bottom-6 rounded bg-ink/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-lime">
            OUT {formatTime(hookEnd)}
          </span>
        </button>
      </div>

      {showHint && (
        <div className="drag-hint-bubble mt-7 flex items-center gap-2 text-sm text-white/55 md:text-base">
          <span className="drag-hint-arrows inline-block font-mono text-lime">
            ← →
          </span>
          <span>
            Don&apos;t like where it started? Drag to your favourite part.
            I&apos;ll learn.
          </span>
        </div>
      )}
    </div>
  );
}
