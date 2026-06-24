'use client';

import { useEffect, useState } from 'react';

export interface AssetMetadata {
  width: number | null;
  height: number | null;
  fileSize: number | null;
  mime: string | null;
}

const EMPTY: AssetMetadata = { width: null, height: null, fileSize: null, mime: null };

export function useAssetMetadata(url: string | undefined, mimeHint?: string): AssetMetadata {
  const [meta, setMeta] = useState<AssetMetadata>(EMPTY);

  useEffect(() => {
    if (!url) {
      setMeta(EMPTY);
      return;
    }

    let cancelled = false;
    setMeta({ width: null, height: null, fileSize: null, mime: mimeHint ?? null });

    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (cancelled) return;
      setMeta((prev) => ({
        ...prev,
        width: img.naturalWidth,
        height: img.naturalHeight,
      }));
    };
    img.src = url;

    void (async () => {
      try {
        const res = await fetch(url, { method: 'HEAD', referrerPolicy: 'no-referrer' });
        if (cancelled || !res.ok) return;
        const length = res.headers.get('content-length');
        const mime = res.headers.get('content-type');
        setMeta((prev) => ({
          ...prev,
          fileSize: length ? Number(length) : prev.fileSize,
          mime: mime ?? prev.mime ?? mimeHint ?? null,
        }));
      } catch {
        // CORS or network — dimensions may still load via <img>.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [url, mimeHint]);

  return meta;
}

export function formatBytes(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTimestamp(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return '—';
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m > 0) return `${m}:${String(s).padStart(2, '0')}`;
  return `${s}s`;
}
