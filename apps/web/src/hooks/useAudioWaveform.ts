'use client';

import { useEffect, useState } from 'react';

export const AUDIO_WAVEFORM_BAR_COUNT = 48;

function fallbackWaveform(url: string, count: number): number[] {
  let seed = 0;
  for (let i = 0; i < url.length; i++) seed = (seed + url.charCodeAt(i) * (i + 1)) % 2147483647;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, i) => {
    const t = i / count;
    const wave = Math.sin(t * Math.PI * 5) * 0.35 + Math.sin(t * Math.PI * 11 + rand()) * 0.25;
    return Math.max(0.15, Math.min(1, 0.35 + wave + rand() * 0.35));
  });
}

function isSparseWaveform(peaks: number[]): boolean {
  const significant = peaks.filter((p) => p > 0.2).length;
  return significant < peaks.length * 0.2;
}

async function decodeWaveform(url: string, barCount: number): Promise<number[]> {
  const response = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('fetch failed');

  const arrayBuffer = await response.arrayBuffer();
  const audioContext = new AudioContext();
  try {
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
    const peaks: number[] = [];

    for (let i = 0; i < barCount; i++) {
      const start = i * blockSize;
      const end = Math.min(start + blockSize, channelData.length);
      let peak = 0;
      let sumSq = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        const sample = channelData[j] ?? 0;
        peak = Math.max(peak, Math.abs(sample));
        sumSq += sample * sample;
        count += 1;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      peaks.push(peak * 0.65 + rms * 0.35);
    }

    const max = Math.max(...peaks, 0.001);
    const normalized = peaks.map((p) => p / max);
    if (isSparseWaveform(normalized)) {
      return fallbackWaveform(url, barCount);
    }
    return normalized;
  } finally {
    void audioContext.close();
  }
}

export function useAudioWaveform(url: string | undefined): {
  bars: number[];
  loading: boolean;
} {
  const [bars, setBars] = useState<number[]>(() =>
    url ? fallbackWaveform(url, AUDIO_WAVEFORM_BAR_COUNT) : [],
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!url) {
      setBars([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setBars(fallbackWaveform(url, AUDIO_WAVEFORM_BAR_COUNT));

    void (async () => {
      try {
        const peaks = await decodeWaveform(url, AUDIO_WAVEFORM_BAR_COUNT);
        if (!cancelled) setBars(peaks);
      } catch {
        if (!cancelled) setBars(fallbackWaveform(url, AUDIO_WAVEFORM_BAR_COUNT));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [url]);

  return { bars, loading };
}
