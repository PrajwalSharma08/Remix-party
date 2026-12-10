"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseSvg, PauseBarsSvg } from "@/components/Icons";
import { WaveformBar } from "@/components/WaveformBar";
import { BRAND } from "@/config/brand";
import { SONGS } from "@/data/songs";
import { loadAllCatalogs } from "@/lib/catalog";
import { formatTime } from "@/lib/setlist";
import {
  addCustomSong,
  addSongRequest,
  extractYouTubeId,
  saveTunedHook,
} from "@/lib/storage";
import { Song } from "@/types/party";

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    elementId: string,
    config: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayer;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface LiveDjPlayerProps {
  initialQueue: Song[];
  summaryLabel: string;
  onChangeAnswers: () => void;
  onExitSet: (played: Song[]) => void;
  onUpdateSongHooks: (songId: string, hookStart: number, hookEnd: number) => void;
}

export function LiveDjPlayer({
  initialQueue,
  summaryLabel,
  onChangeAnswers,
  onExitSet,
  onUpdateSongHooks,
}: LiveDjPlayerProps) {
  const [queue, setQueue] = useState<Song[]>(initialQueue);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [liveDeck, setLiveDeck] = useState<"A" | "B">("A");
  const [isPaused, setIsPaused] = useState(false);
  const [playFull, setPlayFull] = useState(false);
  const [currentTime, setCurrentTime] = useState(
    initialQueue[0]?.hookStart ?? 0
  );
  const [durationSec, setDurationSec] = useState(
    initialQueue[0]?.durationSec ?? 200
  );
  const [agentMsg, setAgentMsg] = useState(
    initialQueue[0]
      ? `Cutting at ${formatTime(initialQueue[0].hookEnd)}, holding the energy`
      : "Queue ready"
  );
  const [sweepKey, setSweepKey] = useState(0);
  const [exitArmed, setExitArmed] = useState(false);
  const [autoplayNeeded, setAutoplayNeeded] = useState(false);
  const [playNextOpen, setPlayNextOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [requestedQuery, setRequestedQuery] = useState<string | null>(null);
  const [playedSongs, setPlayedSongs] = useState<Song[]>(
    initialQueue[0] ? [initialQueue[0]] : []
  );
  const [allCatalog, setAllCatalog] = useState<Song[]>(SONGS);

  const deckARef = useRef<YTPlayer | null>(null);
  const deckBRef = useRef<YTPlayer | null>(null);
  const readyARef = useRef(false);
  const readyBRef = useRef(false);
  const isTransitioningRef = useRef(false);
  const queueRef = useRef(queue);
  const indexRef = useRef(currentIndex);
  const liveDeckRef = useRef(liveDeck);
  const playFullRef = useRef(playFull);
  const isPausedRef = useRef(isPaused);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    indexRef.current = currentIndex;
  }, [currentIndex]);
  useEffect(() => {
    liveDeckRef.current = liveDeck;
  }, [liveDeck]);
  useEffect(() => {
    playFullRef.current = playFull;
  }, [playFull]);
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const currentSong = queue[currentIndex] ?? null;
  const nextSong = queue[currentIndex + 1] ?? null;

  const getActivePlayer = useCallback(() => {
    return liveDeckRef.current === "A" ? deckARef.current : deckBRef.current;
  }, []);

  const cueSongOnDeck = useCallback(
    (deck: "A" | "B", song: Song | null) => {
      const player = deck === "A" ? deckARef.current : deckBRef.current;
      const ready = deck === "A" ? readyARef.current : readyBRef.current;
      if (!player || !ready || !song) return;
      try {
        player.setVolume(0);
        player.cueVideoById({
          videoId: song.youtubeId,
          startSeconds: song.hookStart,
        });
      } catch {
        // Ignore cue errors if player is mid-init
      }
    },
    []
  );

  const finishParty = useCallback(() => {
    try {
      deckARef.current?.pauseVideo();
      deckBRef.current?.pauseVideo();
    } catch {
      // ignore
    }
    onExitSet(playedSongs);
  }, [onExitSet, playedSongs]);

  const advanceTrack = useCallback(
    (reason: string) => {
      if (isTransitioningRef.current) return;
      const q = queueRef.current;
      const nextIdx = indexRef.current + 1;
      if (nextIdx >= q.length) {
        finishParty();
        return;
      }

      isTransitioningRef.current = true;
      const nextTrack = q[nextIdx];
      const outgoingDeck = liveDeckRef.current;
      const incomingDeck = outgoingDeck === "A" ? "B" : "A";
      const outPlayer =
        outgoingDeck === "A" ? deckARef.current : deckBRef.current;
      const inPlayer =
        incomingDeck === "A" ? deckARef.current : deckBRef.current;
      const inReady =
        incomingDeck === "A" ? readyARef.current : readyBRef.current;

      setSweepKey((k) => k + 1);
      setLiveDeck(incomingDeck);
      liveDeckRef.current = incomingDeck;
      setCurrentIndex(nextIdx);
      indexRef.current = nextIdx;
      setPlayFull(false);
      playFullRef.current = false;
      setIsPaused(false);
      isPausedRef.current = false;
      setCurrentTime(nextTrack.hookStart);
      setDurationSec(nextTrack.durationSec);
      setAgentMsg(
        `${reason} · Cutting at ${formatTime(nextTrack.hookEnd)}, holding the energy`
      );
      setPlayedSongs((prev) =>
        prev.some((s) => s.id === nextTrack.id) ? prev : [...prev, nextTrack]
      );

      try {
        if (inPlayer && inReady) {
          inPlayer.loadVideoById({
            videoId: nextTrack.youtubeId,
            startSeconds: nextTrack.hookStart,
          });
          inPlayer.setVolume(100);
          inPlayer.playVideo();
        }
        if (outPlayer) {
          outPlayer.setVolume(0);
          setTimeout(() => {
            try {
              outPlayer.pauseVideo();
              const cueAfter = q[nextIdx + 1] ?? null;
              if (cueAfter) {
                outPlayer.cueVideoById({
                  videoId: cueAfter.youtubeId,
                  startSeconds: cueAfter.hookStart,
                });
              }
            } catch {
              // ignore
            }
          }, 900);
        }
      } catch {
        // ignore player swap exception
      }

      setTimeout(() => {
        isTransitioningRef.current = false;
      }, 1200);
    },
    [finishParty]
  );

  // Initialize YouTube IFrame API & both decks
  useEffect(() => {
    let cancelled = false;

    const initDecks = () => {
      if (cancelled || !window.YT?.Player) return;
      if (deckARef.current || deckBRef.current) return;

      const first = queueRef.current[0];
      const second = queueRef.current[1] ?? null;
      if (!first) return;

      deckARef.current = new window.YT.Player("naux-deck-A", {
        height: "180",
        width: "320",
        videoId: first.youtubeId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          playsinline: 1,
          rel: 0,
          start: first.hookStart,
        },
        events: {
          onReady: () => {
            readyARef.current = true;
            try {
              deckARef.current?.setVolume(100);
              deckARef.current?.seekTo(first.hookStart, true);
              deckARef.current?.playVideo();
            } catch {
              setAutoplayNeeded(true);
            }
          },
          onStateChange: (ev) => {
            if (liveDeckRef.current !== "A") return;
            // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
            if (ev.data === 1) {
              setAutoplayNeeded(false);
              setIsPaused(false);
            } else if (ev.data === 0) {
              advanceTrack("Track finished");
            }
          },
          onError: () => {
            if (liveDeckRef.current === "A") {
              setAgentMsg("Track blocked on embed, mixing next...");
              advanceTrack("Auto-skipped");
            }
          },
        },
      });

      deckBRef.current = new window.YT.Player("naux-deck-B", {
        height: "180",
        width: "320",
        videoId: second?.youtubeId ?? first.youtubeId,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          playsinline: 1,
          rel: 0,
          start: second?.hookStart ?? 0,
        },
        events: {
          onReady: () => {
            readyBRef.current = true;
            if (second) cueSongOnDeck("B", second);
          },
          onStateChange: (ev) => {
            if (liveDeckRef.current !== "B") return;
            if (ev.data === 1) {
              setAutoplayNeeded(false);
              setIsPaused(false);
            } else if (ev.data === 0) {
              advanceTrack("Track finished");
            }
          },
          onError: () => {
            if (liveDeckRef.current === "B") {
              setAgentMsg("Track blocked on embed, mixing next...");
              advanceTrack("Auto-skipped");
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      initDecks();
    } else {
      window.onYouTubeIframeAPIReady = initDecks;
      if (!document.getElementById("yt-iframe-api-script")) {
        const script = document.createElement("script");
        script.id = "yt-iframe-api-script";
        script.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      try {
        deckARef.current?.destroy();
        deckBRef.current?.destroy();
      } catch {
        // ignore
      }
      deckARef.current = null;
      deckBRef.current = null;
      readyARef.current = false;
      readyBRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll playback timer & auto-cut at hookEnd
  useEffect(() => {
    const timer = setInterval(() => {
      if (isPausedRef.current || isTransitioningRef.current) return;
      const active = getActivePlayer();
      const song = queueRef.current[indexRef.current];
      if (!active || !song) return;

      try {
        const state = active.getPlayerState?.();
        const t = active.getCurrentTime?.() ?? 0;
        const d = active.getDuration?.() ?? 0;
        if (d > 10) setDurationSec(Math.round(d));

        if (state === 1) {
          setCurrentTime(Math.round(t));
          if (!playFullRef.current && t >= song.hookEnd) {
            advanceTrack(`Cut at ${formatTime(song.hookEnd)}`);
          }
        }
      } catch {
        // ignore polling error
      }
    }, 350);

    return () => clearInterval(timer);
  }, [advanceTrack, getActivePlayer]);

  // Double-tap exit reset
  useEffect(() => {
    if (!exitArmed) return;
    const t = setTimeout(() => setExitArmed(false), 3000);
    return () => clearTimeout(t);
  }, [exitArmed]);

  const togglePause = useCallback(() => {
    const active = getActivePlayer();
    setIsPaused((prev) => {
      const next = !prev;
      try {
        if (next) {
          active?.pauseVideo();
        } else {
          active?.playVideo();
        }
      } catch {
        // ignore
      }
      return next;
    });
  }, [getActivePlayer]);

  // Spacebar pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (playNextOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playNextOpen, togglePause]);

  const handleSeek = (sec: number) => {
    const active = getActivePlayer();
    setCurrentTime(sec);
    try {
      active?.seekTo(sec, true);
      if (isPaused) {
        active?.playVideo();
        setIsPaused(false);
      }
    } catch {
      // ignore
    }
  };

  const handleHookChange = (hookStart: number, hookEnd: number) => {
    if (!currentSong) return;
    saveTunedHook(currentSong.id, hookStart, hookEnd);
    onUpdateSongHooks(currentSong.id, hookStart, hookEnd);
    setQueue((prev) =>
      prev.map((s) =>
        s.id === currentSong.id ? { ...s, hookStart, hookEnd } : s
      )
    );
    setAgentMsg(`Learned new hook ${formatTime(hookStart)}–${formatTime(hookEnd)}`);
  };

  const handleRemoveNext = () => {
    if (currentIndex + 1 >= queue.length) return;
    const removed = queue[currentIndex + 1];
    const nextQueue = queue.filter((_, idx) => idx !== currentIndex + 1);
    setQueue(nextQueue);
    const newCue = nextQueue[currentIndex + 1] ?? null;
    if (newCue) {
      const cueDeck = liveDeck === "A" ? "B" : "A";
      cueSongOnDeck(cueDeck, newCue);
    }
    setAgentMsg(`Removed "${removed.title}" from up next`);
  };

  const handlePlayFull = () => {
    setPlayFull((prev) => {
      const next = !prev;
      setAgentMsg(
        next
          ? "Playing full track — skipping hook cut"
          : currentSong
            ? `Cutting at ${formatTime(currentSong.hookEnd)}, holding the energy`
            : "Cutting at hook"
      );
      return next;
    });
  };

  const handleInsertNext = (song: Song) => {
    const updated = [...queue];
    // Avoid immediate duplicate right next if already there
    const existingIdx = updated.findIndex(
      (s, i) => i > currentIndex && s.id === song.id
    );
    if (existingIdx !== -1) {
      updated.splice(existingIdx, 1);
    }
    updated.splice(currentIndex + 1, 0, song);
    setQueue(updated);
    const cueDeck = liveDeck === "A" ? "B" : "A";
    cueSongOnDeck(cueDeck, song);
    setPlayNextOpen(false);
    setSearchQuery("");
    setRequestedQuery(null);
    setAgentMsg(`Queued "${song.title}" up next`);
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const all = [...queue, ...allCatalog];
    const matched: Song[] = [];
    for (const s of all) {
      if (seen.has(s.youtubeId)) continue;
      seen.add(s.youtubeId);
      if (
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q)
      ) {
        matched.push(s);
        if (matched.length >= 40) break;
      }
    }
    return matched;
  }, [queue, allCatalog, searchQuery]);

  const handleRequestInModal = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const ytId = extractYouTubeId(trimmed);
    if (ytId) {
      let title = "Custom YouTube Track";
      let artist = "Added by You";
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
        // fallback
      }
      const custom: Song = {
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
      };
      addCustomSong(custom);
      addSongRequest(trimmed, ytId);
      handleInsertNext(custom);
      return;
    }

    addSongRequest(trimmed);
    setRequestedQuery(trimmed);
  };

  const liveLabel = liveDeck;
  const cueLabel = liveDeck === "A" ? "B" : "A";

  return (
    <div className="naux-root relative min-h-dvh overflow-hidden bg-ink font-sans text-white">
      {/* Hidden Dual YouTube Players */}
      <div className="naux-players" data-live={liveDeck}>
        <div id="naux-deck-A" />
        <div id="naux-deck-B" />
      </div>

      {/* Transition Sweep */}
      {sweepKey > 0 && (
        <div
          key={sweepKey}
          aria-hidden="true"
          className="sweep pointer-events-none fixed inset-y-0 left-0 z-10 w-[28vw]"
          style={{
            background:
              "linear-gradient(90deg, transparent, var(--naux-glow-mid), transparent)",
          }}
        />
      )}

      <main
        data-paused={isPaused ? "true" : undefined}
        className="relative flex h-dvh flex-col overflow-clip px-[4vw] pb-[3vh] pt-[3vh]"
      >
        {/* Top Bar */}
        <header className="relative z-20 flex items-center justify-between gap-4 font-display text-2xl tracking-wide md:text-3xl">
          <button
            type="button"
            onClick={() => {
              if (exitArmed) finishParty();
              else setExitArmed(true);
            }}
            className="text-lime transition hover:opacity-85"
          >
            {BRAND.name}
          </button>

          {/* Summary Pill */}
          <div className="hidden items-center gap-3 rounded-full border-2 border-white/15 bg-white/5 px-5 py-1.5 font-sans text-sm font-semibold tracking-wider text-white/75 md:flex">
            <span className="uppercase">{summaryLabel}</span>
            <button
              type="button"
              onClick={onChangeAnswers}
              className="font-display text-lg tracking-wide text-lime transition hover:underline"
            >
              CHANGE
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePause}
              title="Pause / Resume (Space)"
              className="flex items-center gap-2.5 rounded-full border-2 border-white/25 px-4 py-2 font-sans text-sm font-semibold tabular-nums text-white/85 transition hover:border-lime hover:text-lime md:text-base"
            >
              <PauseBarsSvg className="h-3 w-3" />
              <span>
                {formatTime(currentTime)} / {formatTime(durationSec)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (exitArmed) {
                  finishParty();
                } else {
                  setExitArmed(true);
                }
              }}
              aria-label="Exit to home"
              className={`flex h-12 min-w-12 items-center justify-center rounded-full border-2 px-4 font-display text-xl tracking-wide transition md:h-14 md:min-w-14 ${
                exitArmed
                  ? "border-lime bg-lime text-ink"
                  : "border-white/30 text-white/75 hover:border-lime hover:text-lime"
              }`}
            >
              {exitArmed ? "END PARTY? TAP AGAIN" : <CloseSvg className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {/* Stage */}
        <section
          onClick={togglePause}
          className="relative flex min-h-0 flex-1 cursor-pointer items-start overflow-hidden pt-4 [container-type:size] md:items-center md:pt-0"
        >
          {/* Ambient Pulse Glow */}
          <div
            aria-hidden="true"
            className="pulse-glow pointer-events-none absolute -left-[10%] top-[10%] h-[70%] w-[65%] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, var(--naux-glow-soft) 0%, var(--naux-glow) 45%, transparent 72%)",
            }}
          />

          {/* Deck Live */}
          {currentSong && (
            <div
              data-slot="live"
              className="deck relative z-10 w-full md:w-[58%]"
            >
              <div className="flex items-center gap-2.5 font-sans text-xs font-bold uppercase tracking-[0.2em] text-lime md:text-sm">
                <span>DECK {liveLabel}</span>
                <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-lime" />
                <span>LIVE</span>
              </div>

              <h1
                key={currentSong.id}
                className="title-land mt-3 break-words font-display text-[clamp(52px,min(9.5vw,16vh),210px)] uppercase leading-[0.86] text-white"
              >
                {currentSong.title}
              </h1>

              <p className="mt-3 text-[clamp(20px,min(2.6vw,4.4vh),48px)] font-semibold leading-tight text-white/65">
                {currentSong.artist}
              </p>

              <div
                className="mt-6 md:mt-8"
                onClick={(e) => e.stopPropagation()}
              >
                <WaveformBar
                  songId={currentSong.id}
                  durationSec={durationSec}
                  hookStart={currentSong.hookStart}
                  hookEnd={currentSong.hookEnd}
                  currentTime={currentTime}
                  onChangeHook={handleHookChange}
                  onSeek={handleSeek}
                  showHint
                />
              </div>
            </div>
          )}

          {/* Deck Cue */}
          <div
            data-slot="cue"
            className="deck pointer-events-none absolute left-0 top-0 w-full md:top-auto md:w-[58%]"
          >
            <div className="flex items-center gap-2 font-sans text-xs font-bold uppercase tracking-[0.2em] text-white/60 md:text-sm">
              <span>DECK {cueLabel}</span>
              <span>○ CUEING</span>
            </div>
            <p className="mt-3 break-words font-display text-[clamp(56px,8vw,160px)] uppercase leading-[0.86] text-white">
              {nextSong ? nextSong.title : "END OF SET"}
            </p>
            <p className="mt-2 text-[clamp(20px,2.2vw,38px)] font-semibold text-white/55">
              {nextSong
                ? `${nextSong.artist} · Hook ${formatTime(nextSong.hookStart)}`
                : "Last song playing"}
            </p>
          </div>

          {/* Paused Overlay Stamp */}
          {isPaused && (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center text-center">
              <div className="paused-stamp font-display text-[clamp(80px,16vw,220px)] uppercase leading-none tracking-tight">
                PAUSED
              </div>
              <p className="mt-4 font-sans text-sm font-bold uppercase tracking-[0.22em] text-lime md:text-lg">
                AT {formatTime(currentTime)} · SPACE OR TAP TO RESUME
              </p>
            </div>
          )}

          {/* Browser Autoplay Fallback */}
          {autoplayNeeded && !isPaused && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/70 backdrop-blur-sm">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  getActivePlayer()?.playVideo();
                  setAutoplayNeeded(false);
                }}
                className="rounded-3xl bg-lime px-10 py-6 font-display text-4xl text-ink shadow-[0_0_40px_var(--naux-glow-mid)]"
              >
                ▶ TAP TO START AUDIO
              </button>
            </div>
          )}
        </section>

        {/* Agent Bar + Bottom Controls */}
        <footer className="relative z-20 mt-4 flex flex-col gap-4 border-t-2 border-white/10 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="shrink-0 rounded-full border border-lime/50 bg-lime/10 px-3 py-0.5 font-display text-lg tracking-wide text-lime">
                AGENT
              </span>
              <p
                key={agentMsg}
                className="ticker-in truncate text-sm font-semibold uppercase tracking-wider text-white/70 md:text-base"
              >
                {isPaused
                  ? `PAUSED AT ${formatTime(currentTime)}. RESUME PICKS UP EXACTLY HERE`
                  : agentMsg}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {nextSong && (
                <button
                  type="button"
                  onClick={handleRemoveNext}
                  className="rounded-full border-2 border-white/20 px-4 py-1.5 font-display text-lg tracking-wide text-white/75 transition hover:border-lime hover:text-lime"
                >
                  ✕ REMOVE NEXT
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPlayNextOpen(true);
                  loadAllCatalogs().then(setAllCatalog);
                }}
                className="rounded-full border-2 border-lime/70 bg-lime/10 px-4 py-1.5 font-display text-lg tracking-wide text-lime transition hover:bg-lime/20"
              >
                ＋ PLAY NEXT
              </button>
            </div>
          </div>

          {isPaused ? (
            <button
              type="button"
              onClick={togglePause}
              className="h-16 w-full rounded-3xl bg-lime font-display text-3xl tracking-wide text-ink transition hover:opacity-95 md:h-20 md:text-4xl"
            >
              ▶ RESUME
            </button>
          ) : (
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => advanceTrack("Skipped")}
                className="h-16 flex-1 rounded-3xl border-2 border-white/25 font-display text-3xl tracking-wide text-white transition hover:border-lime hover:text-lime md:h-20 md:text-4xl"
              >
                SKIP →
              </button>
              <button
                type="button"
                onClick={handlePlayFull}
                className={`h-16 flex-1 rounded-3xl border-2 font-display text-3xl tracking-wide transition md:h-20 md:text-4xl ${
                  playFull
                    ? "border-lime bg-lime text-ink"
                    : "border-white/25 text-white hover:border-lime hover:text-lime"
                }`}
              >
                {playFull ? "PLAYING FULL ✓" : "PLAY FULL"}
              </button>
            </div>
          )}
        </footer>
      </main>

      {/* PLAY NEXT Modal */}
      {playNextOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/70 backdrop-blur-sm md:items-center md:p-6"
          onClick={() => setPlayNextOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[28px] border-2 border-white/15 bg-ink md:rounded-[28px]"
          >
            <div className="px-6 pt-5 md:px-8">
              <div className="flex items-center justify-between">
                <p className="font-display text-3xl uppercase tracking-wide md:text-4xl">
                  Play next
                </p>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setPlayNextOpen(false)}
                  className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/25 text-xl text-white/70 transition hover:border-lime hover:text-lime"
                >
                  ✕
                </button>
              </div>

              <input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setRequestedQuery(null);
                }}
                placeholder="Search a song or artist (or paste a YouTube link)"
                aria-label="Search songs"
                autoFocus
                className="mt-4 w-full rounded-2xl border-2 border-white/20 bg-transparent px-5 py-3 text-lg text-white placeholder:text-white/35 focus:border-lime focus:outline-none"
              />
            </div>

            <div className="naux-scroll mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-5 md:px-5">
              {searchQuery.trim() === "" ? (
                playedSongs.length === 0 ? (
                  <p className="px-3 py-6 text-white/50">
                    Search any song in the library to play it next.
                  </p>
                ) : (
                  <div>
                    <p className="px-3 pb-1 pt-2 font-display text-lg uppercase tracking-wide text-white/45">
                      Played tonight
                    </p>
                    <ul>
                      {playedSongs.map((song) => (
                        <li key={`played-${song.id}`}>
                          <button
                            type="button"
                            onClick={() => handleInsertNext(song)}
                            className="flex w-full items-center justify-between rounded-2xl px-3 py-3 text-left transition hover:bg-white/5"
                          >
                            <div>
                              <p className="font-display text-2xl uppercase tracking-wide text-white">
                                {song.title}
                              </p>
                              <p className="text-sm text-white/55">
                                {song.artist}
                              </p>
                            </div>
                            <span className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white/60">
                              play it again
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              ) : searchResults.length > 0 ? (
                <ul>
                  {searchResults.map((song) => (
                    <li key={`search-${song.id}`}>
                      <button
                        type="button"
                        onClick={() => handleInsertNext(song)}
                        className="flex w-full items-center justify-between rounded-2xl px-3 py-3 text-left transition hover:bg-white/5"
                      >
                        <div>
                          <p className="font-display text-2xl uppercase tracking-wide text-white">
                            {song.title}
                          </p>
                          <p className="text-sm text-white/55">{song.artist}</p>
                        </div>
                        <span className="font-display text-xl text-lime">
                          ＋ PLAY NEXT
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : requestedQuery ? (
                <p className="px-3 py-6 text-lime">
                  Requested! Saved for your session.
                </p>
              ) : (
                <div className="px-3 py-6">
                  <p className="text-white/55">
                    We don&apos;t have that one in the starter library yet.
                  </p>
                  <button
                    type="button"
                    onClick={handleRequestInModal}
                    className="mt-3 rounded-full border-2 border-lime px-5 py-2 font-display text-xl tracking-wide text-lime transition hover:bg-lime hover:text-ink"
                  >
                    ＋{" "}
                    {extractYouTubeId(searchQuery)
                      ? "ADD YOUTUBE LINK NEXT"
                      : `REQUEST "${searchQuery.trim().slice(0, 40)}"`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
