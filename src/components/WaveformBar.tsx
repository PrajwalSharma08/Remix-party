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
  readOnly?: boolean;
  accentColor?: string;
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
  readOnly = false,
  accentColor = "var(--color-lime)",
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
    <div className="w-full select-none pt-5 pb-5">
      <div
        ref={trackRef}
        onClick={handleTrackClick}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerCancel={() => setDragging(null)}
        onPointerLeave={() => {
          if (dragging) setDragging(null);
        }}
        className={`relative flex w-full items-center gap-[2px] md:gap-[3px] ${
          readOnly ? "cursor-default" : "cursor-pointer"
        } ${compact ? "h-14" : "h-[clamp(56px,11vh,130px)]"}`}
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
                    ? ""
                    : insideHook
                      ? "bg-white/70"
                      : "bg-white/12"
                }`}
                style={{
                  height: `${Math.round(heightRatio * 100)}%`,
                  backgroundColor:
                    played && insideHook ? accentColor : undefined,
                }}
              />
            </div>
          );
        })}

        {/* Playhead hairline */}
        {currentTime > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-[2px] bg-white/90"
            style={{ left: `${playPct}%` }}
          />
        )}

        {/* IN Cut Handle */}
        <button
          type="button"
          disabled={readOnly}
          aria-label={`Hook start ${formatTime(hookStart)}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (readOnly) return;
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragging("in");
            setHasInteracted(true);
          }}
          className={`group absolute inset-y-0 z-10 flex w-6 -translate-x-1/2 items-center justify-center touch-none ${
            readOnly ? "cursor-default" : "cursor-ew-resize"
          } ${showHint && !hasInteracted && !readOnly ? "drag-hint-ring rounded-full" : ""}`}
          style={{ left: `${startPct}%` }}
        >
          <span
            className="h-full w-[3px] rounded-full"
            style={{
              backgroundColor: accentColor,
              boxShadow: `0 0 12px ${accentColor}`,
            }}
          />
          <span
            className="absolute -top-5 whitespace-nowrap rounded bg-ink/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
            style={{ color: accentColor }}
          >
            IN {formatTime(hookStart)}
          </span>
        </button>

        {/* OUT Cut Handle */}
        <button
          type="button"
          disabled={readOnly}
          aria-label={`Hook end ${formatTime(hookEnd)}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (readOnly) return;
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragging("out");
            setHasInteracted(true);
          }}
          className={`group absolute inset-y-0 z-10 flex w-6 -translate-x-1/2 items-center justify-center touch-none ${
            readOnly ? "cursor-default" : "cursor-ew-resize"
          }`}
          style={{ left: `${endPct}%` }}
        >
          <span
            className="h-full w-[3px] rounded-full"
            style={{
              backgroundColor: accentColor,
              boxShadow: `0 0 12px ${accentColor}`,
            }}
          />
          <span
            className="absolute -bottom-5 whitespace-nowrap rounded bg-ink/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
            style={{ color: accentColor }}
          >
            OUT {formatTime(hookEnd)}
          </span>
        </button>
      </div>

      {showHint && (
        <div className="drag-hint-bubble mt-6 flex items-center gap-2 text-xs text-white/55 md:text-sm">
          <span
            className="drag-hint-arrows inline-block font-mono"
            style={{ color: accentColor }}
          >
            ← →
          </span>
          <span>
            Drag IN / OUT handles to tune the drop — saved automatically.
          </span>
        </div>
      )}
    </div>
  );
}
