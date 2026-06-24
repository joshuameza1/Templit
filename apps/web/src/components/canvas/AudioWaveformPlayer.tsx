'use client';

import { useCallback, useId, useRef, useState, type RefObject } from 'react';
import { assetPreviewProps } from '@/lib/assets/preview';
import { AUDIO_WAVEFORM_BAR_COUNT, useAudioWaveform } from '@/hooks/useAudioWaveform';
import {
  formatPlaybackClock,
  PLAYBACK_CLICK_MOVE_THRESHOLD_PX,
  playbackProgressPercent,
  timeFromTrackClientX,
  trackRatioFromClientX,
  type MediaPlaybackState,
} from './MediaPlaybackControls';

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

function VolumeOnIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3.5 5.5v5h2.5L9 13.5V2.5L6 5.5H3.5z" fill="currentColor" />
      <path
        d="M10.5 5.5a3 3 0 0 1 0 5M12 4a5 5 0 0 1 0 8"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function VolumeOffIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3.5 5.5v5h2.5L9 13.5V2.5L6 5.5H3.5z" fill="currentColor" />
      <path d="M11.5 6l3 4M14.5 6l-3 4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

interface AudioWaveformPlayerProps {
  url: string;
  playback: MediaPlaybackState;
}

function AudioPlaybackDock({
  playback,
  progress,
}: {
  playback: MediaPlaybackState;
  progress: number;
}) {
  const { playing, currentTime, duration, togglePlay, seek, ready } = playback;
  const [muted, setMuted] = useState(false);
  const trackDuration = ready && duration > 0 ? duration : 0;

  const toggleMute = () => {
    const el = playback.mediaRef.current;
    if (!el) return;
    const next = !muted;
    el.muted = next;
    setMuted(next);
  };

  return (
    <div className="nodrag nopan relative z-40 mx-3 mb-3 flex shrink-0 items-center gap-2 rounded-full border border-white/12 bg-[#1c1c22]/95 px-2.5 py-1.5 shadow-lg backdrop-blur-sm">
      <button
        type="button"
        className="flex h-5 w-5 shrink-0 items-center justify-center text-white/80 hover:text-white"
        onClick={togglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="ml-px h-3 w-3" />}
      </button>

      <button
        type="button"
        className="flex h-5 w-5 shrink-0 items-center justify-center text-white/55 hover:text-white/85"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute' : 'Mute'}
      >
        {muted ? <VolumeOffIcon className="h-3.5 w-3.5" /> : <VolumeOnIcon className="h-3.5 w-3.5" />}
      </button>

      <span className="shrink-0 tabular-nums text-[10px] leading-none text-white/55">
        {formatPlaybackClock(currentTime)}
        <span className="text-white/30"> / </span>
        {formatPlaybackClock(duration)}
      </span>

      <div className="relative ml-0.5 flex h-3 min-w-0 flex-1 items-center">
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-white/20"
          aria-hidden
        />
        <div
          className="media-playback-fill pointer-events-none absolute top-1/2 left-0 h-[2px] -translate-y-1/2 rounded-full bg-white/50"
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
    </div>
  );
}

function WaveformSvg({
  bars,
  progress,
  clipId,
}: {
  bars: number[];
  progress: number;
  clipId: string;
}) {
  const count = Math.max(bars.length, AUDIO_WAVEFORM_BAR_COUNT);
  const displayBars =
    bars.length >= AUDIO_WAVEFORM_BAR_COUNT
      ? bars
      : [...bars, ...Array.from({ length: AUDIO_WAVEFORM_BAR_COUNT - bars.length }, () => 0.2)];
  const barWidth = 100 / count;
  const clipWidth = Math.max(0, Math.min(100, progress));

  const barElements = (fill: string) =>
    displayBars.map((amp, i) => {
      const height = Math.max(10, amp * 88);
      const x = i * barWidth;
      return (
        <rect
          key={i}
          x={x + barWidth * 0.12}
          y={50 - height / 2}
          width={barWidth * 0.76}
          height={height}
          rx={barWidth * 0.38}
          fill={fill}
        />
      );
    });

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none block h-full w-full"
      aria-hidden
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="0" width={clipWidth} height="100" />
        </clipPath>
      </defs>
      <g>{barElements('rgba(255,255,255,0.28)')}</g>
      <g clipPath={`url(#${clipId})`}>{barElements('rgba(255,255,255,0.9)')}</g>
    </svg>
  );
}

export function AudioWaveformPlayer({ url, playback }: AudioWaveformPlayerProps) {
  const clipId = useId().replace(/:/g, '');
  const audioRef = playback.mediaRef as RefObject<HTMLAudioElement | null>;
  const scrubRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<{ x: number; y: number } | null>(null);
  const { bars } = useAudioWaveform(url);
  const { currentTime, duration, seek, ready } = playback;
  const [hoverPct, setHoverPct] = useState<number | null>(null);

  const trackDuration = ready && duration > 0 ? duration : 0;
  const progress = playbackProgressPercent(currentTime, trackDuration);

  const updateHover = useCallback((clientX: number) => {
    const rect = scrubRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHoverPct(trackRatioFromClientX(clientX, rect) * 100);
  }, []);

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const rect = scrubRef.current?.getBoundingClientRect();
      if (!rect || trackDuration <= 0) return;
      seek(timeFromTrackClientX(clientX, rect, trackDuration));
    },
    [seek, trackDuration],
  );

  return (
    <div className="absolute inset-0 z-[15] flex flex-col bg-[#111114]">
      <audio ref={audioRef} {...assetPreviewProps(url)} preload="auto" className="hidden" />

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-2 pt-3 sm:px-4">
        <div
          ref={scrubRef}
          className="relative h-[min(70%,8.5rem)] w-full cursor-pointer"
          onMouseEnter={(e) => updateHover(e.clientX)}
          onMouseMove={(e) => updateHover(e.clientX)}
          onMouseLeave={() => setHoverPct(null)}
          onPointerDown={(e) => {
            pressRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const press = pressRef.current;
            pressRef.current = null;
            if (!press || trackDuration <= 0) return;
            const dx = e.clientX - press.x;
            const dy = e.clientY - press.y;
            if (dx * dx + dy * dy <= PLAYBACK_CLICK_MOVE_THRESHOLD_PX ** 2) {
              seekFromClientX(e.clientX);
            }
          }}
          onPointerCancel={() => {
            pressRef.current = null;
          }}
        >
          <WaveformSvg bars={bars} progress={progress} clipId={clipId} />

          <div
            className="media-playhead pointer-events-none absolute inset-y-0 z-20 w-px bg-white/90 shadow-[0_0_8px_rgba(255,255,255,0.4)]"
            style={{ left: `${progress}%` }}
            aria-hidden
          />

          {hoverPct !== null && (
            <div
              className="pointer-events-none absolute inset-y-0 z-10 w-px bg-white/70 shadow-[0_0_10px_rgba(255,255,255,0.55)]"
              style={{ left: `${hoverPct}%` }}
              aria-hidden
            />
          )}
        </div>
      </div>

      <AudioPlaybackDock playback={playback} progress={progress} />
    </div>
  );
}
