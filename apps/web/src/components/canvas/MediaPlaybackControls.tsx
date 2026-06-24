'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { MEDIA_OVERLAY_ICON_BTN } from './MediaControlPill';

export function formatPlaybackClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Map current time + duration → progress percent (0–100) for UI positioning. */
export function playbackProgressPercent(currentTime: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  if (!Number.isFinite(currentTime) || currentTime <= 0) return 0;
  return Math.max(0, Math.min(100, (currentTime / duration) * 100));
}

/** Map a 0–1 ratio along a track to seconds. */
export function timeFromTrackRatio(ratio: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const clamped = Math.max(0, Math.min(1, ratio));
  return clamped * duration;
}

/** Map a horizontal click position within a track element to seconds. */
export function timeFromTrackClientX(clientX: number, rect: DOMRect, duration: number): number {
  if (rect.width <= 0) return 0;
  const ratio = (clientX - rect.left) / rect.width;
  return timeFromTrackRatio(ratio, duration);
}

export function trackRatioFromClientX(clientX: number, rect: DOMRect): number {
  if (rect.width <= 0) return 0;
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
}

/** Ignore pointer-up as a click when the user moved more than this (px) — allows node drag. */
export const PLAYBACK_CLICK_MOVE_THRESHOLD_PX = 6;

export interface MediaPlaybackState {
  mediaRef: RefObject<HTMLVideoElement | HTMLAudioElement | null>;
  playing: boolean;
  currentTime: number;
  duration: number;
  ready: boolean;
  togglePlay: () => void;
  seek: (time: number) => void;
}

export function useMediaPlayback(url: string | undefined): MediaPlaybackState {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setReady(false);
  }, [url]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;

    const syncDuration = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
        setReady(true);
      }
    };

    const onPlay = () => setPlaying(true);
    const onPause = () => {
      setPlaying(false);
      setCurrentTime(el.currentTime);
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(el.currentTime);
    };

    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('loadedmetadata', syncDuration);
    el.addEventListener('durationchange', syncDuration);
    el.addEventListener('ended', onEnded);
    syncDuration();

    return () => {
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('loadedmetadata', syncDuration);
      el.removeEventListener('durationchange', syncDuration);
      el.removeEventListener('ended', onEnded);
    };
  }, [url]);

  // Smooth playhead — poll currentTime every frame while playing.
  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !playing) return;

    let frame = 0;
    const tick = () => {
      if (!el.paused && !el.ended) {
        setCurrentTime(el.currentTime);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, url]);

  const togglePlay = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, []);

  const seek = useCallback((time: number) => {
    const el = mediaRef.current;
    if (!el || !Number.isFinite(time)) return;
    const max = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : time;
    const next = Math.max(0, Math.min(time, max));
    el.currentTime = next;
    setCurrentTime(next);
  }, []);

  return { mediaRef, playing, currentTime, duration, ready, togglePlay, seek };
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M5.5 3.5v9l7.5-4.5-7.5-4.5z" />
    </svg>
  );
}

function PauseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <rect x="4.5" y="3.5" width="2.5" height="9" rx="0.5" />
      <rect x="9" y="3.5" width="2.5" height="9" rx="0.5" />
    </svg>
  );
}

interface MediaPlaybackBarProps {
  playback: MediaPlaybackState;
  className?: string;
}

/** Compact play / scrub / time row for media node toolbars. */
export function MediaPlaybackBar({ playback, className = '' }: MediaPlaybackBarProps) {
  const { playing, currentTime, duration, togglePlay, seek, ready } = playback;
  const trackDuration = ready && duration > 0 ? duration : 0;
  const progress = playbackProgressPercent(currentTime, trackDuration);

  return (
    <div className={`nodrag flex w-full min-w-0 items-center gap-1.5 ${className}`}>
      <button
        type="button"
        className={MEDIA_OVERLAY_ICON_BTN}
        onClick={togglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? (
          <PauseIcon className="h-3 w-3" />
        ) : (
          <PlayIcon className="ml-px h-3 w-3" />
        )}
      </button>

      <div className="relative flex h-3 min-w-0 flex-1 items-center">
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-white/25"
          aria-hidden
        />
        <div
          className="media-playback-fill pointer-events-none absolute top-1/2 left-0 h-[2px] -translate-y-1/2 rounded-full bg-white/55"
          style={{ width: `${progress}%` }}
          aria-hidden
        />
        <input
          type="range"
          min={0}
          max={trackDuration}
          step="any"
          value={trackDuration > 0 ? Math.min(currentTime, trackDuration) : 0}
          disabled={!ready || trackDuration <= 0}
          onInput={(e) => {
            const next = Number(e.currentTarget.value);
            if (Number.isFinite(next)) seek(next);
          }}
          className="media-playback-range absolute inset-0 z-[1] w-full cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Seek"
        />
      </div>

      <span className="shrink-0 tabular-nums text-[10px] leading-none text-white/65">
        {formatPlaybackClock(currentTime)}
        <span className="text-white/35"> / </span>
        {formatPlaybackClock(duration)}
      </span>
    </div>
  );
}
