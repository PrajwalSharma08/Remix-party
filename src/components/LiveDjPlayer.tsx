"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseSvg, PauseBarsSvg } from "@/components/Icons";
import { JogWheel } from "@/components/JogWheel";
import { WaveformBar } from "@/components/WaveformBar";
import { BRAND } from "@/config/brand";
import { SONGS } from "@/data/songs";
import { buildSongFromAudioUrl, isDirectAudioUrl } from "@/lib/audioPlaylist";
import { searchAudiusTracks } from "@/lib/audius";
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
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface WebAudioNodes {
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  lpFilter: BiquadFilterNode;
  gainNode: GainNode;
  analyser: AnalyserNode;
}

interface LiveDjPlayerProps {
  initialQueue: Song[];
  summaryLabel: string;
  onChangeAnswers: () => void;
  onExitSet: (played: Song[]) => void;
  onUpdateSongHooks: (
    songId: string,
    hookStart: number,
    hookEnd: number
  ) => void;
}

const VU_SEGMENTS = 12;

function getDirectAudioSrc(song: Song | null): string | null {
  if (!song) return null;
  return song.localAudioUrl ?? song.streamUrl ?? null;
}

function mapFilterSliderToHz(val: number): number {
  // 0 -> 320Hz (warm muffled bass), 100 -> 20000Hz (wide open)
  const ratio = Math.max(0, Math.min(1, val / 100));
  return Math.round(320 * Math.pow(20000 / 320, ratio));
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
  const [loopHook, setLoopHook] = useState(false);

  // Equal-power hardware mixer controls
  const [crossfader, setCrossfader] = useState(0);
  const [volA, setVolA] = useState(100);
  const [volB, setVolB] = useState(100);

  // Real Web Audio 3-Band EQ (-12..+12 dB) & Filter (0..100)
  const [eqBass, setEqBass] = useState(0);
  const [eqMid, setEqMid] = useState(0);
  const [eqHigh, setEqHigh] = useState(0);
  const [eqFilter, setEqFilter] = useState(100);

  const [timeA, setTimeA] = useState(initialQueue[0]?.hookStart ?? 0);
  const [timeB, setTimeB] = useState(initialQueue[1]?.hookStart ?? 0);
  const [durA, setDurA] = useState(initialQueue[0]?.durationSec ?? 200);
  const [durB, setDurB] = useState(initialQueue[1]?.durationSec ?? 200);
  const [vuLevelA, setVuLevelA] = useState(0);
  const [vuLevelB, setVuLevelB] = useState(0);

  const [agentMsg, setAgentMsg] = useState(
    initialQueue[0]
      ? `Cutting at ${formatTime(initialQueue[0].hookEnd)}, holding the energy`
      : "Queue ready"
  );
  const [exitArmed, setExitArmed] = useState(false);
  const [autoplayNeeded, setAutoplayNeeded] = useState(false);
  const [playNextOpen, setPlayNextOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [requestedQuery, setRequestedQuery] = useState<string | null>(null);
  const [audiusResults, setAudiusResults] = useState<Song[]>([]);
  const [searchingAudius, setSearchingAudius] = useState(false);
  const [playedSongs, setPlayedSongs] = useState<Song[]>(
    initialQueue[0] ? [initialQueue[0]] : []
  );
  const [allCatalog, setAllCatalog] = useState<Song[]>(SONGS);

  const deckARef = useRef<YTPlayer | null>(null);
  const deckBRef = useRef<YTPlayer | null>(null);
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const nodesARef = useRef<WebAudioNodes | null>(null);
  const nodesBRef = useRef<WebAudioNodes | null>(null);
  const connectedAudioSetRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());

  const readyARef = useRef(false);
  const readyBRef = useRef(false);
  const initYtDecksRef = useRef<(() => void) | null>(null);
  const pendingYtARef = useRef<{
    song: Song;
    startAt: number;
    play: boolean;
  } | null>(null);
  const pendingYtBRef = useRef<{
    song: Song;
    startAt: number;
    play: boolean;
  } | null>(null);
  const isTransitioningRef = useRef(false);
  const standbyStartedRef = useRef(false);
  const vuPhaseRef = useRef(0);
  const glideIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tokenARef = useRef(0);
  const tokenBRef = useRef(0);

  const queueRef = useRef(queue);
  const playedSongsRef = useRef(playedSongs);
  const indexRef = useRef(currentIndex);
  const liveDeckRef = useRef(liveDeck);
  const playFullRef = useRef(playFull);
  const loopHookRef = useRef(loopHook);
  const isPausedRef = useRef(isPaused);
  const crossfaderRef = useRef(crossfader);
  const volARef = useRef(volA);
  const volBRef = useRef(volB);
  const eqRef = useRef({ bass: eqBass, mid: eqMid, high: eqHigh, filter: eqFilter });

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    playedSongsRef.current = playedSongs;
  }, [playedSongs]);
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
    loopHookRef.current = loopHook;
  }, [loopHook]);
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);
  useEffect(() => {
    crossfaderRef.current = crossfader;
  }, [crossfader]);
  useEffect(() => {
    volARef.current = volA;
  }, [volA]);
  useEffect(() => {
    volBRef.current = volB;
  }, [volB]);
  useEffect(() => {
    eqRef.current = { bass: eqBass, mid: eqMid, high: eqHigh, filter: eqFilter };
  }, [eqBass, eqMid, eqHigh, eqFilter]);

  const deckASong =
    liveDeck === "A"
      ? (queue[currentIndex] ?? null)
      : (queue[currentIndex + 1] ?? null);
  const deckBSong =
    liveDeck === "B"
      ? (queue[currentIndex] ?? null)
      : (queue[currentIndex + 1] ?? null);

  const liveSong = queue[currentIndex] ?? null;
  const nextSong = queue[currentIndex + 1] ?? null;
  const upcomingCrate = queue.slice(currentIndex + 1, currentIndex + 6);

  const ensureWebAudio = useCallback(() => {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }

      const wireElement = (
        el: HTMLAudioElement | null,
        initialLinearGain: number
      ): WebAudioNodes | null => {
        if (!el || connectedAudioSetRef.current.has(el)) return null;
        connectedAudioSetRef.current.add(el);
        const source = ctx.createMediaElementSource(el);
        const low = ctx.createBiquadFilter();
        low.type = "lowshelf";
        low.frequency.value = 250;
        low.gain.value = eqRef.current.bass;

        const mid = ctx.createBiquadFilter();
        mid.type = "peaking";
        mid.frequency.value = 1000;
        mid.Q.value = 1;
        mid.gain.value = eqRef.current.mid;

        const high = ctx.createBiquadFilter();
        high.type = "highshelf";
        high.frequency.value = 4000;
        high.gain.value = eqRef.current.high;

        const lpFilter = ctx.createBiquadFilter();
        lpFilter.type = "lowpass";
        lpFilter.frequency.value = mapFilterSliderToHz(eqRef.current.filter);
        lpFilter.Q.value = 1.2;

        const gainNode = ctx.createGain();
        gainNode.gain.value = Math.max(0, Math.min(1, initialLinearGain));

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;

        source.connect(low);
        low.connect(mid);
        mid.connect(high);
        high.connect(lpFilter);
        lpFilter.connect(gainNode);
        gainNode.connect(analyser);
        analyser.connect(ctx.destination);

        // Let gainNode control level uniformly (crucial on iOS Safari where el.volume is read-only)
        el.volume = 1;

        return { low, mid, high, lpFilter, gainNode, analyser };
      };

      const cfRatio = Math.max(0, Math.min(1, crossfaderRef.current / 100));
      const gA = (volARef.current / 100) * Math.cos(cfRatio * Math.PI * 0.5);
      const gB = (volBRef.current / 100) * Math.sin(cfRatio * Math.PI * 0.5);

      if (!nodesARef.current && audioARef.current) {
        nodesARef.current = wireElement(audioARef.current, gA);
      }
      if (!nodesBRef.current && audioBRef.current) {
        nodesBRef.current = wireElement(audioBRef.current, gB);
      }
    } catch {
      // Fallback cleanly to standard HTML5 audio if AudioContext blocked
    }
  }, []);

  useEffect(() => {
    const hz = mapFilterSliderToHz(eqFilter);
    for (const n of [nodesARef.current, nodesBRef.current]) {
      if (!n) continue;
      n.low.gain.value = eqBass;
      n.mid.gain.value = eqMid;
      n.high.gain.value = eqHigh;
      n.lpFilter.frequency.value = hz;
    }
  }, [eqBass, eqMid, eqHigh, eqFilter]);

  const applyVolumes = useCallback(
    (cfValue: number, vA: number, vB: number) => {
      const ratio = Math.max(0, Math.min(1, cfValue / 100));
      const gainA = Math.round(vA * Math.cos(ratio * Math.PI * 0.5));
      const gainB = Math.round(vB * Math.sin(ratio * Math.PI * 0.5));

      try {
        deckARef.current?.setVolume(gainA);
        deckBRef.current?.setVolume(gainB);
      } catch {
        // ignore
      }
      if (nodesARef.current) {
        nodesARef.current.gainNode.gain.value = Math.max(0, Math.min(1, gainA / 100));
      } else if (audioARef.current) {
        audioARef.current.volume = Math.max(0, Math.min(1, gainA / 100));
      }
      if (nodesBRef.current) {
        nodesBRef.current.gainNode.gain.value = Math.max(0, Math.min(1, gainB / 100));
      } else if (audioBRef.current) {
        audioBRef.current.volume = Math.max(0, Math.min(1, gainB / 100));
      }
    },
    []
  );

  const playDeck = useCallback(
    (deck: "A" | "B", song: Song | null, seekSec?: number) => {
      if (!song) return;
      const startAt = seekSec ?? song.hookStart;
      const directSrc = getDirectAudioSrc(song);

      if (directSrc) {
        ensureWebAudio();
        const yt = deck === "A" ? deckARef.current : deckBRef.current;
        const audio = deck === "A" ? audioARef.current : audioBRef.current;
        try {
          yt?.pauseVideo();
        } catch {
          // ignore
        }
        if (audio) {
          const token =
            deck === "A" ? ++tokenARef.current : ++tokenBRef.current;
          const needsSrcChange = audio.src !== directSrc;
          const seekAndStart = () => {
            const latestToken =
              deck === "A" ? tokenARef.current : tokenBRef.current;
            if (token !== latestToken) return;
            try {
              const dur = audio.duration;
              if (Number.isFinite(dur) && dur > 5) {
                const clampedStart = Math.min(startAt, Math.max(0, dur - 2));
                if (Math.abs(audio.currentTime - clampedStart) > 1.5) {
                  audio.currentTime = clampedStart;
                }
                if (deck === "A") setDurA(Math.round(dur));
                else setDurB(Math.round(dur));
              } else {
                audio.currentTime = startAt;
              }
            } catch {
              // ignore seek errors pre-metadata
            }
            void audio
              .play()
              .then(() => {
                setTimeout(() => {
                  if (
                    audioCtxRef.current?.state === "suspended" &&
                    !isPausedRef.current
                  ) {
                    setAutoplayNeeded(true);
                  }
                }, 180);
              })
              .catch(() => setAutoplayNeeded(true));
          };

          if (needsSrcChange) {
            audio.pause();
            audio.crossOrigin = "anonymous";
            audio.addEventListener("loadedmetadata", seekAndStart, {
              once: true,
            });
            audio.src = directSrc;
            audio.load();
          } else if (audio.readyState >= 1) {
            seekAndStart();
          } else {
            audio.addEventListener("loadedmetadata", seekAndStart, {
              once: true,
            });
          }
        }
        return;
      }

      const audio = deck === "A" ? audioARef.current : audioBRef.current;
      audio?.pause();
      const yt = deck === "A" ? deckARef.current : deckBRef.current;
      const ready = deck === "A" ? readyARef.current : readyBRef.current;
      if (!yt || !ready) {
        if (deck === "A") {
          pendingYtARef.current = { song, startAt, play: true };
        } else {
          pendingYtBRef.current = { song, startAt, play: true };
        }
        initYtDecksRef.current?.();
        return;
      }
      try {
        yt.loadVideoById({ videoId: song.youtubeId, startSeconds: startAt });
        yt.playVideo();
      } catch {
        // ignore
      }
    },
    [ensureWebAudio]
  );

  const pauseDeck = useCallback((deck: "A" | "B") => {
    try {
      const yt = deck === "A" ? deckARef.current : deckBRef.current;
      const audio = deck === "A" ? audioARef.current : audioBRef.current;
      yt?.pauseVideo();
      audio?.pause();
    } catch {
      // ignore
    }
  }, []);

  const cueDeck = useCallback((deck: "A" | "B", song: Song | null) => {
    if (!song) return;
    if (deck === "A") setTimeA(song.hookStart);
    else setTimeB(song.hookStart);
    if (deck === "A") setDurA(song.durationSec);
    else setDurB(song.durationSec);

    const directSrc = getDirectAudioSrc(song);
    if (directSrc) {
      const audio = deck === "A" ? audioARef.current : audioBRef.current;
      if (audio) {
        const token = deck === "A" ? ++tokenARef.current : ++tokenBRef.current;
        const seekStandby = () => {
          const latestToken =
            deck === "A" ? tokenARef.current : tokenBRef.current;
          if (token !== latestToken) return;
          try {
            const dur = audio.duration;
            if (Number.isFinite(dur) && dur > 5) {
              audio.currentTime = Math.min(song.hookStart, Math.max(0, dur - 2));
              if (deck === "A") setDurA(Math.round(dur));
              else setDurB(Math.round(dur));
            }
          } catch {
            // ignore standby seek failure
          }
        };
        if (audio.src !== directSrc) {
          audio.pause();
          audio.crossOrigin = "anonymous";
          audio.addEventListener("loadedmetadata", seekStandby, { once: true });
          audio.src = directSrc;
          audio.load();
        } else if (audio.readyState >= 1) {
          audio.pause();
          seekStandby();
        }
      }
      return;
    }

    const yt = deck === "A" ? deckARef.current : deckBRef.current;
    const ready = deck === "A" ? readyARef.current : readyBRef.current;
    if (!yt || !ready) {
      if (deck === "A") {
        pendingYtARef.current = { song, startAt: song.hookStart, play: false };
      } else {
        pendingYtBRef.current = { song, startAt: song.hookStart, play: false };
      }
      initYtDecksRef.current?.();
      return;
    }
    try {
      yt.cueVideoById({
        videoId: song.youtubeId,
        startSeconds: song.hookStart,
      });
    } catch {
      // ignore
    }
  }, []);

  const finishParty = useCallback(() => {
    if (glideIntervalRef.current) {
      clearInterval(glideIntervalRef.current);
      glideIntervalRef.current = null;
    }
    isTransitioningRef.current = false;
    pauseDeck("A");
    pauseDeck("B");
    onExitSet(playedSongsRef.current);
  }, [onExitSet, pauseDeck]);

  const advanceTrack = useCallback(
    (reason: string) => {
      if (isTransitioningRef.current) return;
      const q = queueRef.current;
      const nextIdx = indexRef.current + 1;
      if (nextIdx >= q.length) {
        finishParty();
        return;
      }

      if (glideIntervalRef.current) {
        clearInterval(glideIntervalRef.current);
        glideIntervalRef.current = null;
      }

      isTransitioningRef.current = true;
      standbyStartedRef.current = false;
      const nextTrack = q[nextIdx];
      const outgoingDeck = liveDeckRef.current;
      const incomingDeck = outgoingDeck === "A" ? "B" : "A";

      playDeck(incomingDeck, nextTrack, nextTrack.hookStart);

      setLiveDeck(incomingDeck);
      liveDeckRef.current = incomingDeck;
      setCurrentIndex(nextIdx);
      indexRef.current = nextIdx;
      setPlayFull(false);
      playFullRef.current = false;
      setLoopHook(false);
      loopHookRef.current = false;
      setIsPaused(false);
      isPausedRef.current = false;

      if (incomingDeck === "A") {
        setTimeA(nextTrack.hookStart);
        setDurA(nextTrack.durationSec);
      } else {
        setTimeB(nextTrack.hookStart);
        setDurB(nextTrack.durationSec);
      }

      setAgentMsg(
        `${reason} · Mixed into Deck ${incomingDeck} (Cut at ${formatTime(nextTrack.hookEnd)})`
      );
      setPlayedSongs((prev) =>
        prev.some((s) => s.id === nextTrack.id) ? prev : [...prev, nextTrack]
      );

      const startCf = crossfaderRef.current;
      const targetCf = incomingDeck === "B" ? 100 : 0;
      const steps = 24;
      let stepCount = 0;

      glideIntervalRef.current = setInterval(() => {
        stepCount++;
        const p = stepCount / steps;
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const val = Math.round(startCf + (targetCf - startCf) * eased);
        setCrossfader(val);
        crossfaderRef.current = val;
        applyVolumes(val, volARef.current, volBRef.current);

        if (stepCount >= steps) {
          if (glideIntervalRef.current) {
            clearInterval(glideIntervalRef.current);
            glideIntervalRef.current = null;
          }
          pauseDeck(outgoingDeck);
          const cueAfter = queueRef.current[nextIdx + 1] ?? null;
          if (cueAfter) {
            cueDeck(outgoingDeck, cueAfter);
          }
          isTransitioningRef.current = false;
        }
      }, 55);
    },
    [applyVolumes, cueDeck, finishParty, pauseDeck, playDeck]
  );

  // Initialize YouTube IFrame API (only when needed) & first track (YouTube or Direct Stream)
  useEffect(() => {
    let cancelled = false;
    let ytRequested = false;
    const first = queueRef.current[0];
    const second = queueRef.current[1] ?? null;

    if (first && getDirectAudioSrc(first)) {
      playDeck("A", first, first.hookStart);
    }
    if (second && getDirectAudioSrc(second)) {
      cueDeck("B", second);
    }

    const initDecks = () => {
      if (cancelled || !window.YT?.Player) return;
      if (deckARef.current || deckBRef.current) return;
      const ytFallbackSong = queueRef.current.find((s) => !getDirectAudioSrc(s));
      const ytFirstId =
        first && !getDirectAudioSrc(first)
          ? first.youtubeId
          : pendingYtARef.current?.song.youtubeId ??
            ytFallbackSong?.youtubeId ??
            "k4yXQkG2s1E";
      const ytSecondId =
        second && !getDirectAudioSrc(second)
          ? second.youtubeId
          : pendingYtBRef.current?.song.youtubeId ?? ytFirstId;

      deckARef.current = new window.YT.Player("naux-deck-A", {
        height: "180",
        width: "320",
        videoId: ytFirstId,
        playerVars: {
          autoplay: first && !getDirectAudioSrc(first) ? 1 : 0,
          controls: 0,
          disablekb: 1,
          playsinline: 1,
          rel: 0,
          start: first?.hookStart ?? 0,
        },
        events: {
          onReady: () => {
            readyARef.current = true;
            applyVolumes(crossfaderRef.current, volARef.current, volBRef.current);
            const pendingA = pendingYtARef.current;
            pendingYtARef.current = null;
            if (pendingA) {
              try {
                if (pendingA.play) {
                  deckARef.current?.loadVideoById({
                    videoId: pendingA.song.youtubeId,
                    startSeconds: pendingA.startAt,
                  });
                  deckARef.current?.playVideo();
                } else {
                  deckARef.current?.cueVideoById({
                    videoId: pendingA.song.youtubeId,
                    startSeconds: pendingA.startAt,
                  });
                }
              } catch {
                // ignore
              }
            } else if (first && !getDirectAudioSrc(first)) {
              try {
                deckARef.current?.seekTo(first.hookStart, true);
                deckARef.current?.playVideo();
              } catch {
                setAutoplayNeeded(true);
              }
            }
          },
          onStateChange: (ev) => {
            if (liveDeckRef.current !== "A") return;
            if (getDirectAudioSrc(queueRef.current[indexRef.current] ?? null)) return;
            if (ev.data === 1) {
              setAutoplayNeeded(false);
              setIsPaused(false);
            } else if (ev.data === 0) {
              advanceTrack("Track finished");
            }
          },
          onError: () => {
            if (
              liveDeckRef.current === "A" &&
              !getDirectAudioSrc(queueRef.current[indexRef.current] ?? null)
            ) {
              setAgentMsg("Track unavailable on embed, mixing next...");
              advanceTrack("Auto-skipped");
            }
          },
        },
      });

      deckBRef.current = new window.YT.Player("naux-deck-B", {
        height: "180",
        width: "320",
        videoId: ytSecondId,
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
            applyVolumes(crossfaderRef.current, volARef.current, volBRef.current);
            const pendingB = pendingYtBRef.current;
            pendingYtBRef.current = null;
            if (pendingB) {
              try {
                if (pendingB.play) {
                  deckBRef.current?.loadVideoById({
                    videoId: pendingB.song.youtubeId,
                    startSeconds: pendingB.startAt,
                  });
                  deckBRef.current?.playVideo();
                } else {
                  deckBRef.current?.cueVideoById({
                    videoId: pendingB.song.youtubeId,
                    startSeconds: pendingB.startAt,
                  });
                }
              } catch {
                // ignore
              }
            } else if (second && !getDirectAudioSrc(second)) {
              cueDeck("B", second);
            }
          },
          onStateChange: (ev) => {
            if (liveDeckRef.current !== "B") return;
            if (getDirectAudioSrc(queueRef.current[indexRef.current] ?? null)) return;
            if (ev.data === 1) {
              setAutoplayNeeded(false);
              setIsPaused(false);
            } else if (ev.data === 0) {
              advanceTrack("Track finished");
            }
          },
          onError: () => {
            if (
              liveDeckRef.current === "B" &&
              !getDirectAudioSrc(queueRef.current[indexRef.current] ?? null)
            ) {
              setAgentMsg("Track unavailable on embed, mixing next...");
              advanceTrack("Auto-skipped");
            }
          },
        },
      });
    };

    const ensureYtLoaded = () => {
      if (cancelled || ytRequested) return;
      ytRequested = true;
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
    };

    initYtDecksRef.current = ensureYtLoaded;

    if (queueRef.current.some((s) => !getDirectAudioSrc(s))) {
      ensureYtLoaded();
    }

    return () => {
      cancelled = true;
      initYtDecksRef.current = null;
      if (glideIntervalRef.current) {
        clearInterval(glideIntervalRef.current);
        glideIntervalRef.current = null;
      }
      try {
        deckARef.current?.destroy();
        deckBRef.current?.destroy();
        void audioCtxRef.current?.close();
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

  // Poll active playback, loop hook, auto-cut, and compute real/simulated VU levels
  useEffect(() => {
    const freqBuf = new Uint8Array(32);

    const readAnalyserLevel = (nodes: WebAudioNodes | null): number | null => {
      if (!nodes) return null;
      nodes.analyser.getByteFrequencyData(freqBuf);
      let sum = 0;
      for (let i = 0; i < freqBuf.length; i++) sum += freqBuf[i];
      const avg = sum / freqBuf.length;
      if (avg <= 1) return null;
      return Math.min(VU_SEGMENTS, Math.max(1, Math.round((avg / 185) * VU_SEGMENTS)));
    };

    const timer = setInterval(() => {
      if (isPausedRef.current) {
        setVuLevelA(0);
        setVuLevelB(0);
        return;
      }
      vuPhaseRef.current = (vuPhaseRef.current + 1) % 1000;
      const cfRatio = crossfaderRef.current / 100;
      const wA = Math.cos(cfRatio * Math.PI * 0.5) * (volARef.current / 100);
      const wB = Math.sin(cfRatio * Math.PI * 0.5) * (volBRef.current / 100);

      const realA = readAnalyserLevel(nodesARef.current);
      const realB = readAnalyserLevel(nodesBRef.current);

      setVuLevelA(
        realA !== null
          ? Math.round(realA * Math.max(0.15, wA))
          : Math.round(
              VU_SEGMENTS *
                Math.max(0.08, wA) *
                (0.55 + 0.4 * Math.abs(Math.sin(vuPhaseRef.current * 0.85)))
            )
      );
      setVuLevelB(
        realB !== null
          ? Math.round(realB * Math.max(0.15, wB))
          : Math.round(
              VU_SEGMENTS *
                Math.max(0.08, wB) *
                (0.55 + 0.4 * Math.abs(Math.cos(vuPhaseRef.current * 0.95)))
            )
      );

      if (isTransitioningRef.current) return;
      const activeDeck = liveDeckRef.current;
      const song = queueRef.current[indexRef.current];
      if (!song) return;

      let t = 0;
      let d = song.durationSec;
      let playing = false;
      const isDirect = Boolean(getDirectAudioSrc(song));

      if (isDirect) {
        const audio = activeDeck === "A" ? audioARef.current : audioBRef.current;
        if (audio) {
          if (audio.ended) {
            advanceTrack("Track finished");
            return;
          }
          if (!audio.paused) {
            playing = true;
            t = audio.currentTime;
            if (audio.duration && Number.isFinite(audio.duration)) {
              d = Math.round(audio.duration);
            }
          }
        }
      } else {
        const yt = activeDeck === "A" ? deckARef.current : deckBRef.current;
        try {
          if (yt?.getPlayerState?.() === 1) {
            playing = true;
            t = yt.getCurrentTime?.() ?? 0;
            const ytDur = yt.getDuration?.() ?? 0;
            if (ytDur > 10) d = Math.round(ytDur);
          }
        } catch {
          // ignore
        }
      }

      if (playing) {
        if (activeDeck === "A") {
          setTimeA(Math.round(t));
          setDurA(d);
        } else {
          setTimeB(Math.round(t));
          setDurB(d);
        }

        const effectiveHookEnd = Math.min(
          song.hookEnd,
          Math.max(song.hookStart + 8, d - 2)
        );
        if (loopHookRef.current && t >= effectiveHookEnd) {
          if (isDirect) {
            const audio =
              activeDeck === "A" ? audioARef.current : audioBRef.current;
            if (audio) audio.currentTime = song.hookStart;
          } else {
            const yt = activeDeck === "A" ? deckARef.current : deckBRef.current;
            yt?.seekTo(song.hookStart, true);
          }
        } else if (!playFullRef.current && t >= effectiveHookEnd) {
          advanceTrack(`Cut at ${formatTime(effectiveHookEnd)}`);
        }
      }
    }, 260);

    return () => clearInterval(timer);
  }, [advanceTrack]);

  // Double-tap exit reset
  useEffect(() => {
    if (!exitArmed) return;
    const t = setTimeout(() => setExitArmed(false), 3000);
    return () => clearTimeout(t);
  }, [exitArmed]);

  const togglePause = useCallback(() => {
    const activeDeck = liveDeckRef.current;
    const song = queueRef.current[indexRef.current];
    setIsPaused((prev) => {
      const next = !prev;
      if (next) {
        pauseDeck("A");
        pauseDeck("B");
      } else if (song) {
        if (getDirectAudioSrc(song)) {
          ensureWebAudio();
          const audio =
            activeDeck === "A" ? audioARef.current : audioBRef.current;
          void audio?.play();
        } else {
          const yt = activeDeck === "A" ? deckARef.current : deckBRef.current;
          yt?.playVideo();
        }
      }
      return next;
    });
  }, [ensureWebAudio, pauseDeck]);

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

  const handleSeekDeck = (deck: "A" | "B", sec: number) => {
    const song = deck === "A" ? deckASong : deckBSong;
    if (!song) return;
    const clamped = Math.max(0, Math.min(song.durationSec - 1, sec));
    if (deck === "A") setTimeA(clamped);
    else setTimeB(clamped);

    if (getDirectAudioSrc(song)) {
      const audio = deck === "A" ? audioARef.current : audioBRef.current;
      if (audio) audio.currentTime = clamped;
    } else {
      const yt = deck === "A" ? deckARef.current : deckBRef.current;
      try {
        yt?.seekTo(clamped, true);
        if (deck === liveDeck && isPaused) {
          yt?.playVideo();
          setIsPaused(false);
        }
      } catch {
        // ignore
      }
    }
  };

  const handleHookChange = (song: Song, hookStart: number, hookEnd: number) => {
    saveTunedHook(song.id, hookStart, hookEnd);
    onUpdateSongHooks(song.id, hookStart, hookEnd);
    setQueue((prev) =>
      prev.map((s) => (s.id === song.id ? { ...s, hookStart, hookEnd } : s))
    );
    setAgentMsg(
      `Tuned hook ${formatTime(hookStart)}–${formatTime(hookEnd)} for ${song.title}`
    );
  };

  const handleCrossfaderChange = (val: number) => {
    setCrossfader(val);
    crossfaderRef.current = val;
    applyVolumes(val, volA, volB);

    if (!isPaused && !standbyStartedRef.current) {
      if (liveDeck === "A" && val >= 8 && deckBSong) {
        standbyStartedRef.current = true;
        playDeck("B", deckBSong, deckBSong.hookStart);
        setAgentMsg(`Blending Deck A + Deck B (${deckBSong.title})`);
      } else if (liveDeck === "B" && val <= 92 && deckASong) {
        standbyStartedRef.current = true;
        playDeck("A", deckASong, deckASong.hookStart);
        setAgentMsg(`Blending Deck B + Deck A (${deckASong.title})`);
      }
    }
  };

  const handleRemoveQueuedAt = (queueIdx: number) => {
    if (queueIdx <= currentIndex || queueIdx >= queue.length) return;
    const removed = queue[queueIdx];
    const nextQueue = queue.filter((_, idx) => idx !== queueIdx);
    setQueue(nextQueue);
    if (queueIdx === currentIndex + 1) {
      const standbyDeck = liveDeck === "A" ? "B" : "A";
      const replacement = nextQueue[currentIndex + 1] ?? null;
      if (replacement) cueDeck(standbyDeck, replacement);
    }
    setAgentMsg(`Removed "${removed.title}" from crate`);
  };

  const handlePromoteToNext = (queueIdx: number) => {
    if (queueIdx <= currentIndex + 1 || queueIdx >= queue.length) return;
    const nextQueue = [...queue];
    const [picked] = nextQueue.splice(queueIdx, 1);
    nextQueue.splice(currentIndex + 1, 0, picked);
    setQueue(nextQueue);
    const standbyDeck = liveDeck === "A" ? "B" : "A";
    cueDeck(standbyDeck, picked);
    setAgentMsg(`Cued "${picked.title}" onto Deck ${standbyDeck}`);
  };

  const handleInsertNext = (song: Song) => {
    const updated = [...queue];
    const existingIdx = updated.findIndex(
      (s, i) => i > currentIndex && s.id === song.id
    );
    if (existingIdx !== -1) {
      updated.splice(existingIdx, 1);
    }
    updated.splice(currentIndex + 1, 0, song);
    setQueue(updated);
    const standbyDeck = liveDeck === "A" ? "B" : "A";
    cueDeck(standbyDeck, song);
    setPlayNextOpen(false);
    setSearchQuery("");
    setRequestedQuery(null);
    setAgentMsg(`Loaded "${song.title}" onto Deck ${standbyDeck}`);
  };

  const handleLocalFilesSelected = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const newTracks: Song[] = files.map((file, idx) => {
      const objectUrl = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 56);
      return {
        id: `local-${Date.now()}-${idx}`,
        youtubeId: `local-${Date.now()}-${idx}`,
        title: cleanName || `Local Track ${idx + 1}`,
        artist: "Local Audio · Ad-Free",
        language: "hindi",
        genres: ["dance"],
        energy: 9,
        durationSec: 210,
        hookStart: 20,
        hookEnd: 85,
        localAudioUrl: objectUrl,
        source: "local",
      };
    });

    const updated = [...queue];
    updated.splice(currentIndex + 1, 0, ...newTracks);
    setQueue(updated);
    const standbyDeck = liveDeck === "A" ? "B" : "A";
    cueDeck(standbyDeck, newTracks[0]);
    setPlayNextOpen(false);
    setAgentMsg(
      `Loaded ${newTracks.length} ad-free local track${newTracks.length > 1 ? "s" : ""} starting on Deck ${standbyDeck}`
    );
    e.target.value = "";
  };

  const handleSearchAudiusLive = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setSearchingAudius(true);
    const res = await searchAudiusTracks(trimmed);
    setAudiusResults(res);
    setSearchingAudius(false);
  };

  const searchResults = useMemo(() => {
    const raw = searchQuery.trim();
    const q = raw.toLowerCase();
    if (!q || isDirectAudioUrl(raw) || extractYouTubeId(raw)) return [];
    const seen = new Set<string>();
    const audiusSet = new Set(audiusResults.map((r) => r.id));
    const all = [...audiusResults, ...queue, ...allCatalog];
    const matched: Song[] = [];
    for (const s of all) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      if (
        audiusSet.has(s.id) ||
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q)
      ) {
        matched.push(s);
        if (matched.length >= 45) break;
      }
    }
    return matched;
  }, [audiusResults, queue, allCatalog, searchQuery]);

  const handleRequestInModal = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    if (isDirectAudioUrl(trimmed)) {
      const customMp3 = buildSongFromAudioUrl(trimmed, 0);
      addCustomSong(customMp3);
      handleInsertNext(customMp3);
      return;
    }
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
        source: "youtube",
      };
      addCustomSong(custom);
      addSongRequest(trimmed, ytId);
      handleInsertNext(custom);
      return;
    }

    addSongRequest(trimmed);
    setRequestedQuery(trimmed);
  };

  const handleAudioError = (deckSide: "A" | "B") => {
    const isLive = liveDeckRef.current === deckSide;
    const targetIdx = isLive ? indexRef.current : indexRef.current + 1;
    const track = queueRef.current[targetIdx] ?? null;
    if (!getDirectAudioSrc(track)) return;

    if (isLive) {
      setAgentMsg(`Stream error on Deck ${deckSide}, mixing next...`);
      advanceTrack("Auto-skipped");
    } else if (track) {
      const nextQueue = queueRef.current.filter((_, idx) => idx !== targetIdx);
      setQueue(nextQueue);
      queueRef.current = nextQueue;
      const replacement = nextQueue[targetIdx] ?? null;
      if (replacement) cueDeck(deckSide, replacement);
    }
  };

  const activeSongIsDirectAudio = Boolean(getDirectAudioSrc(liveSong));

  const renderDeckPanel = (side: "A" | "B") => {
    const song = side === "A" ? deckASong : deckBSong;
    const isLive = liveDeck === side;
    const curTime = side === "A" ? timeA : timeB;
    const curDur = side === "A" ? durA : durB;
    const accent = side === "A" ? "var(--color-lime)" : "var(--deck-b)";

    if (!song) {
      return (
        <div className="flex min-w-0 flex-col items-center justify-center rounded-3xl border-2 border-white/10 bg-[#0c1018]/90 p-6 text-center">
          <p className="font-display text-xl uppercase tracking-wider text-white/40">
            DECK {side} · STANDBY
          </p>
          <p className="mt-2 text-sm text-white/45">
            No more tracks queued. Use + PLAY NEXT to add a song.
          </p>
        </div>
      );
    }

    const progressRatio = curDur > 0 ? curTime / curDur : 0;
    const isAdFree = Boolean(getDirectAudioSrc(song));

    return (
      <div
        className={`relative flex min-w-0 flex-col justify-between rounded-3xl border-2 p-4 transition-all duration-300 sm:p-5 ${
          isLive
            ? "bg-[#0d121c]/95 shadow-[0_0_40px_var(--naux-glow)]"
            : "border-white/15 bg-[#0a0d14]/85 opacity-85"
        }`}
        style={{
          borderColor: isLive ? accent : undefined,
        }}
      >
        {/* Deck Top Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="rounded-full px-2.5 py-0.5 font-sans text-xs font-bold uppercase tracking-widest"
              style={{
                backgroundColor: isLive ? accent : "rgba(255,255,255,0.08)",
                color: isLive ? "#06080d" : "rgba(255,255,255,0.7)",
              }}
            >
              DECK {side} {isLive ? "● ON AIR" : "○ CUED"}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                isAdFree
                  ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-300"
                  : "border-white/15 text-white/55"
              }`}
            >
              {song.source === "local"
                ? song.streamUrl && !song.localAudioUrl
                  ? "MP3 · 0 ADS"
                  : "LOCAL · 0 ADS"
                : song.source === "audius"
                  ? "AUDIUS · 0 ADS"
                  : `NRG ${song.energy}/10`}
            </span>
          </div>

          <span className="font-mono text-xs font-semibold tabular-nums text-white/65">
            {formatTime(curTime)} / {formatTime(curDur)}
          </span>
        </div>

        {/* Jog Wheel + Proportional Song Title */}
        <div className="mt-3 flex items-center gap-3 sm:mt-4 sm:gap-4">
          <JogWheel
            youtubeId={song.youtubeId}
            artworkUrl={song.artworkUrl}
            source={song.source}
            title={song.title}
            isLive={isLive}
            isPlaying={!isPaused}
            progressRatio={progressRatio}
            deckSide={side}
            onClick={() => {
              if (isLive) togglePause();
              else advanceTrack(`Switched to Deck ${side}`);
            }}
          />

          <div className="min-w-0 flex-1">
            <h2
              title={song.title}
              className="line-clamp-2 break-words [overflow-wrap:anywhere] font-display text-[clamp(20px,5.2vw,36px)] uppercase leading-[0.95] tracking-wide text-white lg:text-[clamp(22px,2.4vw,36px)]"
            >
              {song.title}
            </h2>
            <p className="mt-1.5 truncate text-sm font-medium text-white/60 sm:text-base">
              {song.artist}
            </p>
            <p
              className="mt-1.5 font-mono text-xs tabular-nums"
              style={{ color: accent }}
            >
              HOOK {formatTime(song.hookStart)} – {formatTime(song.hookEnd)}
            </p>
          </div>
        </div>

        {/* Deck Waveform */}
        <div className="mt-3">
          <WaveformBar
            songId={song.id}
            durationSec={curDur}
            hookStart={song.hookStart}
            hookEnd={song.hookEnd}
            currentTime={curTime}
            onChangeHook={(hStart, hEnd) => handleHookChange(song, hStart, hEnd)}
            onSeek={(sec) => handleSeekDeck(side, sec)}
            compact
            readOnly={!isLive}
            showHint={isLive}
            accentColor={accent}
          />
        </div>

        {/* Performance Pads / Cue Controls */}
        {isLive ? (
          <div className="mt-2 grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => handleSeekDeck(side, song.hookStart)}
              className="rounded-xl border border-white/20 bg-white/5 py-2 font-display text-sm tracking-wide text-white transition hover:border-lime hover:text-lime sm:text-base"
            >
              HOOK IN
            </button>
            <button
              type="button"
              onClick={() => handleSeekDeck(side, curTime - 10)}
              className="rounded-xl border border-white/20 bg-white/5 py-2 font-display text-sm tracking-wide text-white transition hover:border-lime hover:text-lime sm:text-base"
            >
              -10S
            </button>
            <button
              type="button"
              onClick={() => handleSeekDeck(side, curTime + 10)}
              className="rounded-xl border border-white/20 bg-white/5 py-2 font-display text-sm tracking-wide text-white transition hover:border-lime hover:text-lime sm:text-base"
            >
              +10S
            </button>
            <button
              type="button"
              onClick={() => {
                setLoopHook((v) => {
                  const next = !v;
                  setAgentMsg(
                    next
                      ? `Looping hook ${formatTime(song.hookStart)}–${formatTime(song.hookEnd)}`
                      : `Loop off · Cutting at ${formatTime(song.hookEnd)}`
                  );
                  return next;
                });
              }}
              className={`rounded-xl border py-2 font-display text-sm tracking-wide transition sm:text-base ${
                loopHook
                  ? "border-lime bg-lime text-ink"
                  : "border-white/20 bg-white/5 text-white hover:border-lime hover:text-lime"
              }`}
            >
              {loopHook ? "LOOP ✓" : "LOOP"}
            </button>
          </div>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleRemoveQueuedAt(currentIndex + 1)}
              className="rounded-xl border border-white/20 bg-white/5 py-2 font-display text-sm tracking-wide text-white/75 transition hover:border-lime hover:text-lime sm:text-base"
            >
              ✕ SKIP CUE
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayNextOpen(true);
                void loadAllCatalogs().then(setAllCatalog);
              }}
              className="rounded-xl border border-white/20 bg-white/5 py-2 font-display text-sm tracking-wide text-white transition hover:border-lime hover:text-lime sm:text-base"
            >
              ＋ SWAP TRACK
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="naux-root relative min-h-dvh overflow-x-hidden bg-ink font-sans text-white">
      {/* Offscreen Dual YouTube + Direct MP3/Audius Audio Elements */}
      <div className="naux-players" data-live={liveDeck}>
        <div id="naux-deck-A" />
        <div id="naux-deck-B" />
      </div>
      <audio
        ref={audioARef}
        crossOrigin="anonymous"
        preload="auto"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 5) setDurA(Math.round(dur));
        }}
        onError={() => handleAudioError("A")}
      />
      <audio
        ref={audioBRef}
        crossOrigin="anonymous"
        preload="auto"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 5) setDurB(Math.round(dur));
        }}
        onError={() => handleAudioError("B")}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={handleLocalFilesSelected}
      />

      {/* Ambient Stage Glow */}
      <div
        aria-hidden="true"
        className="pulse-glow pointer-events-none fixed left-1/2 top-1/3 -z-10 h-[55vh] w-[75vw] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, var(--naux-glow) 0%, transparent 70%)",
        }}
      />

      <main
        data-paused={isPaused ? "true" : undefined}
        className="relative mx-auto flex min-h-dvh max-w-7xl flex-col justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
      >
        {/* Top Hardware Header */}
        <header className="relative z-20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (exitArmed) finishParty();
                else setExitArmed(true);
              }}
              className="font-display text-2xl tracking-wide text-lime transition hover:opacity-85 sm:text-3xl"
            >
              {BRAND.name}
            </button>
            <span className="hidden rounded-full border border-lime/40 bg-lime/10 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-widest text-lime sm:inline-block">
              PRO CONSOLE
            </span>
          </div>

          <div className="hidden items-center gap-3 rounded-full border border-white/15 bg-white/5 px-4 py-1 text-xs font-semibold tracking-wider text-white/75 md:flex">
            <span className="uppercase">{summaryLabel}</span>
            <button
              type="button"
              onClick={onChangeAnswers}
              className="font-display text-base tracking-wide text-lime transition hover:underline"
            >
              CHANGE
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={togglePause}
              title="Pause / Resume (Space)"
              className="flex items-center gap-2 rounded-full border border-white/25 bg-white/5 px-3.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-white/85 transition hover:border-lime hover:text-lime sm:text-sm"
            >
              <PauseBarsSvg className="h-3 w-3" />
              <span>
                {liveDeck === "A"
                  ? `${formatTime(timeA)} / ${formatTime(durA)}`
                  : `${formatTime(timeB)} / ${formatTime(durB)}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (exitArmed) finishParty();
                else setExitArmed(true);
              }}
              aria-label="Exit to home"
              className={`flex h-10 min-w-10 items-center justify-center rounded-full border px-3 font-display text-sm tracking-wide transition sm:h-11 sm:min-w-11 sm:text-base ${
                exitArmed
                  ? "border-lime bg-lime text-ink"
                  : "border-white/25 text-white/75 hover:border-lime hover:text-lime"
              }`}
            >
              {exitArmed ? "END? TAP AGAIN" : <CloseSvg className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Mobile Setlist Summary & Edit Bar */}
        <div className="flex items-center justify-between gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-white/75 md:hidden">
          <span className="truncate uppercase">{summaryLabel}</span>
          <button
            type="button"
            onClick={onChangeAnswers}
            className="shrink-0 font-display text-sm tracking-wide text-lime"
          >
            CHANGE SET
          </button>
        </div>

        {/* Main 3-Column Pro DJ Console */}
        <section className="relative grid flex-1 grid-cols-1 items-stretch gap-3 sm:gap-4 lg:grid-cols-[1fr_270px_1fr]">
          {/* LEFT: DECK A */}
          {renderDeckPanel("A")}

          {/* CENTER: DJ MIXER + REAL 3-BAND EQ */}
          <div className="flex min-w-0 flex-col justify-between gap-3 rounded-3xl border-2 border-white/15 bg-[#0b0f17]/95 p-4">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">
                DJ MIXER
              </p>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                  activeSongIsDirectAudio
                    ? "bg-emerald-400/15 text-emerald-300"
                    : "bg-white/10 text-white/50"
                }`}
              >
                {activeSongIsDirectAudio ? "EQ ACTIVE" : "EQ: MP3/AUDIUS"}
              </span>
            </div>

            {/* Stereo VU Meters */}
            <div className="flex items-center justify-center gap-6 py-0.5">
              {[
                { label: "CH A", level: vuLevelA, color: "var(--color-lime)" },
                { label: "CH B", level: vuLevelB, color: "var(--deck-b)" },
              ].map((ch) => (
                <div key={ch.label} className="flex flex-col items-center gap-1">
                  <div className="flex flex-col-reverse gap-0.5">
                    {Array.from({ length: VU_SEGMENTS }, (_, sIdx) => {
                      const lit = sIdx < ch.level;
                      const isPeak = sIdx >= 10;
                      return (
                        <span
                          key={sIdx}
                          className="block h-1 w-6 rounded-sm transition-opacity duration-100"
                          style={{
                            backgroundColor: !lit
                              ? "rgba(255,255,255,0.09)"
                              : isPeak
                                ? "#ff4d6d"
                                : ch.color,
                            opacity: lit ? 1 : 0.6,
                          }}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] font-bold text-white/55">
                    {ch.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Real Web Audio 3-Band EQ & Filter */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 lg:grid-cols-1 lg:gap-y-1.5 lg:p-2.5">
              <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                <div className="flex items-center justify-between lg:contents">
                  <span className="font-mono text-[10px] font-bold text-white/60 lg:w-11 lg:shrink-0">
                    BASS
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-white/55 lg:order-3 lg:w-12 lg:shrink-0 lg:text-right">
                    {eqBass > 0 ? "+" : ""}
                    {eqBass}dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={eqBass}
                  aria-label="BASS"
                  onChange={(e) => setEqBass(Number(e.target.value))}
                  style={{ "--fader-color": "var(--color-lime)" } as React.CSSProperties}
                  className="dj-fader w-full cursor-pointer lg:order-2 lg:min-w-0 lg:flex-1"
                />
              </div>

              <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                <div className="flex items-center justify-between lg:contents">
                  <span className="font-mono text-[10px] font-bold text-white/60 lg:w-11 lg:shrink-0">
                    MID
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-white/55 lg:order-3 lg:w-12 lg:shrink-0 lg:text-right">
                    {eqMid > 0 ? "+" : ""}
                    {eqMid}dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={eqMid}
                  aria-label="MID"
                  onChange={(e) => setEqMid(Number(e.target.value))}
                  style={{ "--fader-color": "var(--color-lime)" } as React.CSSProperties}
                  className="dj-fader w-full cursor-pointer lg:order-2 lg:min-w-0 lg:flex-1"
                />
              </div>

              <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                <div className="flex items-center justify-between lg:contents">
                  <span className="font-mono text-[10px] font-bold text-white/60 lg:w-11 lg:shrink-0">
                    HIGH
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-white/55 lg:order-3 lg:w-12 lg:shrink-0 lg:text-right">
                    {eqHigh > 0 ? "+" : ""}
                    {eqHigh}dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={eqHigh}
                  aria-label="HIGH"
                  onChange={(e) => setEqHigh(Number(e.target.value))}
                  style={{ "--fader-color": "var(--color-lime)" } as React.CSSProperties}
                  className="dj-fader w-full cursor-pointer lg:order-2 lg:min-w-0 lg:flex-1"
                />
              </div>

              <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                <div className="flex items-center justify-between lg:contents">
                  <span className="font-mono text-[10px] font-bold text-white/60 lg:w-11 lg:shrink-0">
                    FILTER
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-white/55 lg:order-3 lg:w-12 lg:shrink-0 lg:text-right">
                    {eqFilter >= 98
                      ? "OPEN"
                      : `${mapFilterSliderToHz(eqFilter)}Hz`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={eqFilter}
                  aria-label="FILTER"
                  onChange={(e) => setEqFilter(Number(e.target.value))}
                  style={{ "--fader-color": "var(--color-lime)" } as React.CSSProperties}
                  className="dj-fader w-full cursor-pointer lg:order-2 lg:min-w-0 lg:flex-1"
                />
              </div>
            </div>

            {/* Channel Gains */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-black/30 p-2.5">
              <div>
                <div className="flex justify-between font-mono text-[10px] text-white/60">
                  <span>GAIN A</span>
                  <span>{volA}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volA}
                  aria-label="Deck A Volume"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolA(v);
                    applyVolumes(crossfader, v, volB);
                  }}
                  style={{ "--fader-color": "var(--color-lime)" } as React.CSSProperties}
                  className="dj-fader mt-1.5 w-full cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between font-mono text-[10px] text-white/60">
                  <span>GAIN B</span>
                  <span>{volB}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volB}
                  aria-label="Deck B Volume"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolB(v);
                    applyVolumes(crossfader, volA, v);
                  }}
                  style={{ "--fader-color": "var(--deck-b)" } as React.CSSProperties}
                  className="dj-fader mt-1.5 w-full cursor-pointer"
                />
              </div>
            </div>

            {/* Hardware Crossfader */}
            <div className="rounded-2xl border border-white/10 bg-black/35 p-2.5">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] font-bold tracking-wider">
                <span className="text-lime">DECK A</span>
                <span className="text-white/45">CROSSFADER</span>
                <span className="text-[#ff9f1c]">DECK B</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={crossfader}
                aria-label="Crossfader between Deck A and Deck B"
                onChange={(e) => handleCrossfaderChange(Number(e.target.value))}
                className="dj-crossfader w-full cursor-ew-resize"
              />
            </div>

            {/* Mixer Transport Actions */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={!nextSong}
                onClick={() => advanceTrack("Auto-mixed")}
                className="w-full rounded-2xl bg-lime py-2.5 font-display text-2xl tracking-wide text-ink transition hover:opacity-95 disabled:opacity-40"
              >
                AUTO MIX →
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={togglePause}
                  className="rounded-xl border border-white/25 py-1.5 font-display text-lg tracking-wide text-white transition hover:border-lime hover:text-lime"
                >
                  {isPaused ? "▶ RESUME" : "❚❚ PAUSE"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlayFull((prev) => {
                      const next = !prev;
                      setAgentMsg(
                        next
                          ? "Playing full track — auto-cut paused"
                          : liveSong
                            ? `Cutting at ${formatTime(liveSong.hookEnd)}, holding the energy`
                            : "Cutting at hook"
                      );
                      return next;
                    });
                  }}
                  className={`rounded-xl border py-1.5 font-display text-lg tracking-wide transition ${
                    playFull
                      ? "border-lime bg-lime text-ink"
                      : "border-white/25 text-white hover:border-lime hover:text-lime"
                  }`}
                >
                  {playFull ? "FULL ✓" : "PLAY FULL"}
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: DECK B */}
          {renderDeckPanel("B")}

          {/* Paused Stamp Overlay */}
          {isPaused && (
            <div
              onClick={togglePause}
              className="fixed inset-0 z-30 flex cursor-pointer flex-col items-center justify-center bg-ink/80 px-6 text-center backdrop-blur-sm"
            >
              <div className="paused-stamp font-display text-[clamp(64px,16vw,160px)] uppercase leading-none tracking-tight">
                PAUSED
              </div>
              <p className="mt-3 font-sans text-xs font-bold uppercase tracking-[0.22em] text-lime sm:text-base">
                AT{" "}
                {formatTime(liveDeck === "A" ? timeA : timeB)} · SPACE OR TAP
                TO RESUME
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  finishParty();
                }}
                className="mt-8 rounded-full border-2 border-white/25 px-5 py-2 font-display text-lg tracking-wide text-white/75 transition hover:border-lime hover:text-lime"
              >
                END PARTY
              </button>
            </div>
          )}

          {/* Browser Autoplay Fallback */}
          {autoplayNeeded && !isPaused && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/80 px-6 backdrop-blur-sm">
              <button
                type="button"
                onClick={() => {
                  if (liveSong) playDeck(liveDeck, liveSong, liveSong.hookStart);
                  setAutoplayNeeded(false);
                }}
                className="rounded-3xl bg-lime px-8 py-5 font-display text-3xl text-ink shadow-[0_0_40px_var(--naux-glow-mid)]"
              >
                ▶ TAP TO START AUDIO
              </button>
            </div>
          )}
        </section>

        {/* Bottom Up-Next Crate & Agent Strip */}
        <footer className="relative z-20 flex flex-col gap-3 rounded-2xl border border-white/15 bg-[#0b0f17]/90 px-4 py-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="flex min-w-0 items-center gap-2.5 sm:flex-1">
              <span className="shrink-0 rounded-full border border-lime/50 bg-lime/10 px-2.5 py-0.5 font-display text-base tracking-wide text-lime">
                AI DJ
              </span>
              <p
                key={agentMsg}
                className="ticker-in min-w-0 flex-1 truncate font-mono text-xs font-semibold uppercase tracking-wider text-white/75 sm:text-sm"
              >
                {isPaused
                  ? `PAUSED AT ${formatTime(liveDeck === "A" ? timeA : timeB)}. RESUME PICKS UP HERE`
                  : agentMsg}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full border border-emerald-400/50 bg-emerald-400/10 px-3 py-1 font-display text-sm tracking-wide text-emerald-300 transition hover:bg-emerald-400/20 sm:px-3.5 sm:text-base"
              >
                ＋ MULTI-MP3 (0 ADS)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlayNextOpen(true);
                  void loadAllCatalogs().then(setAllCatalog);
                }}
                className="rounded-full border border-lime/70 bg-lime/10 px-3.5 py-1 font-display text-sm tracking-wide text-lime transition hover:bg-lime/20 sm:px-4 sm:text-base"
              >
                ＋ PLAY NEXT
              </button>
            </div>
          </div>

          {/* Up-Next Crate Strip */}
          {upcomingCrate.length > 0 && (
            <div className="naux-scroll flex items-center gap-2 overflow-x-auto pb-0.5">
              <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-widest text-white/40">
                UP NEXT:
              </span>
              {upcomingCrate.map((track, offset) => {
                const qIdx = currentIndex + 1 + offset;
                const isCuedNext = offset === 0;
                return (
                  <div
                    key={`${track.id}-${qIdx}`}
                    className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-xs ${
                      isCuedNext
                        ? "border-[#ff9f1c]/70 bg-[#ff9f1c]/10 text-white"
                        : "border-white/15 bg-white/5 text-white/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handlePromoteToNext(qIdx)}
                      title={
                        isCuedNext
                          ? "Currently cued on standby deck"
                          : "Load onto standby deck next"
                      }
                      className="max-w-[170px] truncate text-left font-medium hover:text-lime"
                    >
                      {isCuedNext ? "CUED: " : `${offset + 1}. `}
                      {track.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveQueuedAt(qIdx)}
                      aria-label={`Remove ${track.title}`}
                      className="text-white/45 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </footer>
      </main>

      {/* PLAY NEXT Modal (Library + Live Ad-Free Audius Search + Multi-MP3) */}
      {playNextOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/75 backdrop-blur-sm md:items-center md:p-6"
          onClick={() => setPlayNextOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[28px] border-2 border-white/15 bg-ink md:rounded-[28px]"
          >
            <div className="px-6 pt-5 md:px-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-3xl uppercase tracking-wide md:text-4xl">
                  Play next
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-full border border-emerald-400/60 bg-emerald-400/10 px-3.5 py-1.5 font-display text-base text-emerald-300 transition hover:bg-emerald-400/20"
                  >
                    ＋ ADD LOCAL MP3S (0 ADS)
                  </button>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setPlayNextOpen(false)}
                    className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/25 text-xl text-white/70 transition hover:border-lime hover:text-lime"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setRequestedQuery(null);
                  }}
                  placeholder="Search Audius ad-free remixes, 7,753+ catalog, or paste MP3 / YouTube URL"
                  aria-label="Search songs"
                  autoFocus
                  className="w-full flex-1 rounded-2xl border-2 border-white/20 bg-transparent px-4 py-2.5 text-base text-white placeholder:text-white/35 focus:border-lime focus:outline-none sm:px-5 sm:py-3 sm:text-lg"
                />
                <button
                  type="button"
                  disabled={!searchQuery.trim() || searchingAudius}
                  onClick={() => void handleSearchAudiusLive(searchQuery)}
                  className="shrink-0 rounded-2xl border-2 border-emerald-400/70 bg-emerald-400/10 px-4 py-2.5 font-display text-lg text-emerald-300 transition hover:bg-emerald-400/20 disabled:opacity-40 sm:text-xl"
                >
                  {searchingAudius ? "…" : "⚡ AD-FREE SEARCH"}
                </button>
              </div>
            </div>

            <div className="naux-scroll mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-5 md:px-5">
              {searchQuery.trim() === "" ? (
                playedSongs.length === 0 ? (
                  <p className="px-3 py-6 text-white/50">
                    Search any song in the library or tap ⚡ AD-FREE SEARCH for
                    direct Audius MP3 remixes.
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
                            <div className="min-w-0 pr-4">
                              <p className="truncate font-display text-2xl uppercase tracking-wide text-white">
                                {song.title}
                              </p>
                              <p className="truncate text-sm text-white/55">
                                {song.artist}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full border border-white/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white/60">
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
                        <div className="min-w-0 pr-4">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-display text-2xl uppercase tracking-wide text-white">
                              {song.title}
                            </p>
                            {song.source === "audius" && (
                              <span className="shrink-0 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                                0 ADS
                              </span>
                            )}
                          </div>
                          <p className="truncate text-sm text-white/55">
                            {song.artist}
                          </p>
                        </div>
                        <span className="shrink-0 font-display text-xl text-lime">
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
                    No local match. Tap ⚡ AD-FREE SEARCH above or request it.
                  </p>
                  <button
                    type="button"
                    onClick={handleRequestInModal}
                    className="mt-3 rounded-full border-2 border-lime px-5 py-2 font-display text-xl tracking-wide text-lime transition hover:bg-lime hover:text-ink"
                  >
                    ＋{" "}
                    {isDirectAudioUrl(searchQuery)
                      ? "ADD AD-FREE MP3 URL NEXT"
                      : extractYouTubeId(searchQuery)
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
