"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { CloseSvg } from "@/components/Icons";
import { WaveformBar } from "@/components/WaveformBar";
import { BRAND } from "@/config/brand";
import { CATALOG_META, SONGS } from "@/data/songs";
import { loadAllCatalogs } from "@/lib/catalog";
import { formatTime } from "@/lib/setlist";
import {
  EMPTY_HOOKS,
  applyHookOverride,
  getTunedHooks,
  saveTunedHook,
  subscribeStorage,
} from "@/lib/storage";
import { Song } from "@/types/party";

interface YTPlayerSimple {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

export default function TunePage() {
  const [index, setIndex] = useState(0);
  const [listening, setListening] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [savedNotice, setSavedNotice] = useState(false);
  const [fullCatalog, setFullCatalog] = useState<Song[]>(SONGS);

  const hookMap = useSyncExternalStore(
    subscribeStorage,
    getTunedHooks,
    () => EMPTY_HOOKS
  );

  const playerRef = useRef<YTPlayerSimple | null>(null);
  const readyRef = useRef(false);

  useEffect(() => {
    let active = true;
    loadAllCatalogs().then((all) => {
      if (active && all.length > 0) setFullCatalog(all);
    });
    return () => {
      active = false;
    };
  }, []);

  const songs: Song[] = useMemo(() => {
    return fullCatalog.map((s) => applyHookOverride(s, hookMap));
  }, [fullCatalog, hookMap]);

  const currentSong = songs[index % songs.length];

  useEffect(() => {
    let cancelled = false;

    const init = () => {
      if (cancelled || !window.YT?.Player || playerRef.current) return;
      playerRef.current = new window.YT.Player("remix-tune-yt", {
        videoId: currentSong.youtubeId,
        playerVars: {
          autoplay: 0,
          controls: 1,
          playsinline: 1,
          rel: 0,
          start: currentSong.hookStart,
        },
        events: {
          onReady: () => {
            readyRef.current = true;
          },
          onStateChange: (ev) => {
            setListening(ev.data === 1);
          },
        },
      }) as unknown as YTPlayerSimple;
    };

    if (window.YT?.Player) {
      init();
    } else {
      window.onYouTubeIframeAPIReady = init;
      if (!document.getElementById("yt-iframe-api-script")) {
        const s = document.createElement("script");
        s.id = "yt-iframe-api-script";
        s.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(s);
      }
    }

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
      readyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (!playerRef.current || !readyRef.current) return;
      try {
        if (playerRef.current.getPlayerState?.() === 1) {
          setCurrentTime(Math.round(playerRef.current.getCurrentTime?.() ?? 0));
        }
      } catch {
        // ignore
      }
    }, 400);
    return () => clearInterval(id);
  }, []);

  const loadSongInPlayer = (song: Song, autoPlay: boolean) => {
    setCurrentTime(song.hookStart);
    if (!playerRef.current || !readyRef.current) return;
    try {
      playerRef.current.loadVideoById({
        videoId: song.youtubeId,
        startSeconds: song.hookStart,
      });
      if (!autoPlay) {
        playerRef.current.pauseVideo();
      }
    } catch {
      // ignore
    }
  };

  const handleTogglePlay = () => {
    if (!playerRef.current || !readyRef.current) return;
    try {
      if (listening) {
        playerRef.current.pauseVideo();
        setListening(false);
      } else {
        playerRef.current.seekTo(currentSong.hookStart, true);
        playerRef.current.playVideo();
        setListening(true);
      }
    } catch {
      // ignore
    }
  };

  const handleHookChange = (hookStart: number, hookEnd: number) => {
    saveTunedHook(currentSong.id, hookStart, hookEnd);
  };

  const handleSaveAndNext = () => {
    saveTunedHook(currentSong.id, currentSong.hookStart, currentSong.hookEnd);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1200);
    const nextIdx = (index + 1) % songs.length;
    setIndex(nextIdx);
    loadSongInPlayer(songs[nextIdx], listening);
  };

  const handleSkip = () => {
    const nextIdx = (index + 1) % songs.length;
    setIndex(nextIdx);
    loadSongInPlayer(songs[nextIdx], listening);
  };

  const handleShuffle = () => {
    const nextIdx = Math.floor(Math.random() * songs.length);
    setIndex(nextIdx);
    loadSongInPlayer(songs[nextIdx], listening);
  };

  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-16 pt-6 sm:px-6 sm:pb-20 sm:pt-10 md:px-10">
        <header className="flex items-center justify-between gap-2 font-display text-2xl tracking-wide sm:text-3xl">
          <Link href="/" className="text-lime transition hover:opacity-85">
            {BRAND.name}
          </Link>
          <Link
            href="/"
            aria-label="Exit to home"
            className="flex h-10 min-w-10 items-center justify-center rounded-full border-2 border-white/30 text-white/75 transition hover:border-lime hover:text-lime sm:h-14 sm:min-w-14"
          >
            <CloseSvg className="h-5 w-5 sm:h-6 sm:w-6" />
          </Link>
        </header>

        <div className="mt-7 sm:mt-10">
          <p className="font-display text-lg uppercase tracking-wider text-lime sm:text-xl">
            {Math.max(songs.length, CATALOG_META.totalSongs)} SONGS READY
          </p>
          <h1 className="mt-2 font-display text-[clamp(34px,9.5vw,96px)] uppercase leading-[0.9]">
            HELP PICK THE BEST PART
          </h1>
          <p className="mt-3 text-base text-white/65 sm:text-lg">
            Drag IN and OUT to set where the DJ enters and cuts out. Saved
            automatically in your browser.
          </p>
        </div>

        <div className="mt-7 grid gap-8 sm:mt-10 sm:gap-10 md:grid-cols-[1fr_min(38vw,420px)] md:items-start">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/45 sm:text-sm">
              TRACK {(index % songs.length) + 1} OF {songs.length}
            </p>
            <h2 className="mt-2 font-display text-2xl uppercase leading-none text-white sm:text-3xl md:text-5xl">
              {currentSong.title}
            </h2>
            <p className="mt-2 text-base text-white/60 sm:text-xl">
              {currentSong.artist}
            </p>

            <div className="mt-6 sm:mt-8">
              <WaveformBar
                songId={currentSong.id}
                durationSec={currentSong.durationSec}
                hookStart={currentSong.hookStart}
                hookEnd={currentSong.hookEnd}
                currentTime={currentTime}
                onChangeHook={handleHookChange}
                onSeek={(sec) => {
                  setCurrentTime(sec);
                  playerRef.current?.seekTo(sec, true);
                  playerRef.current?.playVideo();
                }}
              />
            </div>

            <div className="mt-7 grid grid-cols-2 gap-3 sm:mt-10 sm:flex sm:flex-wrap sm:items-center sm:gap-4">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="col-span-2 rounded-2xl bg-lime px-5 py-3 font-display text-2xl text-ink transition hover:opacity-90 sm:px-7 sm:py-4 sm:text-3xl"
              >
                {listening ? "❚❚ PAUSE" : "▶ START LISTENING"}
              </button>

              <button
                type="button"
                onClick={handleSaveAndNext}
                className="col-span-2 rounded-2xl border-2 border-lime px-5 py-3 font-display text-2xl text-lime transition hover:bg-lime hover:text-ink sm:px-7 sm:py-4 sm:text-3xl"
              >
                {savedNotice ? "SAVED ✓" : "SAVE & NEXT →"}
              </button>

              <button
                type="button"
                onClick={handleSkip}
                className="rounded-2xl border-2 border-white/25 px-4 py-3 font-display text-xl text-white/75 transition hover:border-white/60 hover:text-white sm:px-6 sm:py-4 sm:text-2xl"
              >
                SKIP
              </button>

              <button
                type="button"
                onClick={handleShuffle}
                className="rounded-2xl border-2 border-white/25 px-4 py-3 font-display text-xl text-white/75 transition hover:border-lime hover:text-lime sm:px-6 sm:py-4 sm:text-2xl"
              >
                SHUFFLE
              </button>
            </div>

            <p className="mt-4 text-sm tabular-nums text-white/45">
              Hook window: {formatTime(currentSong.hookStart)} –{" "}
              {formatTime(currentSong.hookEnd)} (
              {currentSong.hookEnd - currentSong.hookStart}s)
            </p>
          </div>

          <div className="w-full min-w-0">
            <div className="aspect-video w-full overflow-hidden rounded-3xl border-2 border-white/15 bg-black">
              <div id="remix-tune-yt" className="h-full w-full" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
