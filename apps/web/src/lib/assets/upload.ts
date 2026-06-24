'use client';

import { getAccessToken } from '@/lib/supabase/client';
import { ALLOWED_UPLOAD_MIMES, type MediaAssetKind } from './storage';

export interface UploadedAsset {
  url: string;
  mime: string;
  fileName: string;
  fileSize: number;
  assetId: string;
  kind: MediaAssetKind;
}

export interface ProbedMediaFile {
  file: File;
  kind: MediaAssetKind;
  mime: string;
  width?: number;
  height?: number;
  duration?: number;
}

function normalizeMime(file: File): string | null {
  const mime = file.type?.split(';')[0]?.trim().toLowerCase();
  if (mime && ALLOWED_UPLOAD_MIMES.has(mime)) return mime;
  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.m4a')) return 'audio/mp4';
  return null;
}

export function isAllowedMediaFile(file: File): boolean {
  return normalizeMime(file) !== null;
}

export function filterAllowedMediaFiles(files: FileList | File[]): File[] {
  return [...files].filter(isAllowedMediaFile);
}

export function fileMatchesKind(file: File, kind: MediaAssetKind): boolean {
  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name);
  const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a)$/i.test(file.name);
  if (kind === 'video') return isVideo;
  if (kind === 'audio') return isAudio;
  return !isVideo && !isAudio;
}

export async function probeImageFile(file: File): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not read image dimensions'));
      img.src = url;
    });
    return { width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function probeVideoFile(file: File): Promise<{
  width: number;
  height: number;
  duration: number;
}> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Could not read video metadata'));
      video.src = url;
    });
    return {
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function probeAudioFile(file: File): Promise<{ duration: number }> {
  const url = URL.createObjectURL(file);
  try {
    const audio = document.createElement('audio');
    await new Promise<void>((resolve, reject) => {
      audio.onloadedmetadata = () => resolve();
      audio.onerror = () => reject(new Error('Could not read audio metadata'));
      audio.src = url;
    });
    return { duration: audio.duration };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function probeMediaFile(file: File): Promise<ProbedMediaFile | null> {
  const mime = normalizeMime(file);
  if (!mime) return null;
  const kind = mime.startsWith('image/')
    ? 'image'
    : mime.startsWith('video/')
      ? 'video'
      : 'audio';
  if (kind === 'image') {
    const dims = await probeImageFile(file);
    return { file, kind, mime, width: dims.width, height: dims.height };
  }
  if (kind === 'video') {
    const meta = await probeVideoFile(file);
    return {
      file,
      kind,
      mime,
      width: meta.width,
      height: meta.height,
      duration: meta.duration,
    };
  }
  const meta = await probeAudioFile(file);
  return { file, kind, mime, duration: meta.duration };
}

export async function uploadWorkspaceAsset(
  workspaceId: string,
  file: File,
): Promise<UploadedAsset> {
  const token = await getAccessToken();
  const form = new FormData();
  form.append('workspaceId', workspaceId);
  form.append('file', file);

  const res = await fetch('/api/assets/upload', {
    method: 'POST',
    body: form,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Upload failed');
  }

  return data as UploadedAsset;
}
