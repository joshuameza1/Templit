export const RUN_ASSETS_BUCKET = 'run-assets';

export const UPLOAD_MAX_BYTES = 104857600; // 100 MB — matches bucket file_size_limit

export const ALLOWED_UPLOAD_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-wav',
]);

export type MediaAssetKind = 'image' | 'video' | 'audio';

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'video/mp4':
      return 'mp4';
    case 'video/webm':
      return 'webm';
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/wav':
    case 'audio/x-wav':
      return 'wav';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/mp4':
      return 'm4a';
    default:
      return 'png';
  }
}

export function mediaKindFromMime(mime: string): MediaAssetKind | null {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return null;
}

export function sanitizeUploadFilename(name: string): string {
  const base = name.replace(/[/\\]/g, '_').replace(/[^\w.\-() ]+/g, '_').trim();
  return base.length > 0 ? base.slice(0, 180) : 'upload';
}
