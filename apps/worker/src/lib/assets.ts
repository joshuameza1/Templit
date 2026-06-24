import type { SupabaseClient } from '@supabase/supabase-js';

function formatFetchError(context: string, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err);
  return new Error(`${context}: ${detail}`);
}

export const RUN_ASSETS_BUCKET = 'run-assets';

let bucketReady: Promise<void> | null = null;

function extensionForMime(mime: string): string {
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

function mimeFromUrl(url: string): string | undefined {
  const lower = url.split('?')[0]?.toLowerCase() ?? '';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.png')) return 'image/png';
  return undefined;
}

/** Object path inside run-assets from a public storage URL. */
export function parseRunAssetStoragePath(url: string): string | null {
  const marker = '/storage/v1/object/public/run-assets/';
  const idx = url.indexOf(marker);
  if (idx < 0) return null;
  const path = url.slice(idx + marker.length).split('?')[0]?.split('#')[0];
  return path && path.length > 0 ? path : null;
}

/** Load generation/reference bytes — prefers Supabase SDK for run-assets URLs. */
export async function fetchRunAssetBytes(
  supabase: SupabaseClient,
  url: string,
): Promise<Uint8Array> {
  const storagePath = parseRunAssetStoragePath(url);
  if (storagePath) {
    const { data, error } = await supabase.storage.from(RUN_ASSETS_BUCKET).download(storagePath);
    if (error) {
      throw new Error(`Failed to load stored asset (${storagePath}): ${error.message}`);
    }
    return new Uint8Array(await data.arrayBuffer());
  }

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000), redirect: 'follow' });
    if (!res.ok) {
      throw new Error(`Failed to fetch asset (${res.status}): ${url}`);
    }
    return new Uint8Array(await res.arrayBuffer());
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Failed to fetch asset')) throw err;
    throw formatFetchError(`Cannot download reference image from ${url}`, err);
  }
}

export async function ensureRunAssetsBucket(supabase: SupabaseClient): Promise<void> {
  if (!bucketReady) {
    bucketReady = (async () => {
      const { data: buckets, error: listError } = await supabase.storage.listBuckets();
      if (listError) throw new Error(`Storage list failed: ${listError.message}`);
      if (buckets?.some((b) => b.id === RUN_ASSETS_BUCKET)) return;

      const { error: createError } = await supabase.storage.createBucket(RUN_ASSETS_BUCKET, {
        public: true,
      });
      if (createError && !/already exists/i.test(createError.message)) {
        throw new Error(`Storage bucket create failed: ${createError.message}`);
      }
    })();
  }
  await bucketReady;
}

/**
 * Download a remote generation URL and store it in Supabase Storage so the
 * canvas can render a stable URL (Atlas OSS blocks browser hotlinks).
 */
export async function persistRunAsset(
  supabase: SupabaseClient,
  opts: {
    workspaceId: string;
    runId: string;
    nodeId: string;
    sourceUrl: string;
    mime?: string;
  },
): Promise<string> {
  await ensureRunAssetsBucket(supabase);

  const res = await fetch(opts.sourceUrl, {
    signal: AbortSignal.timeout(120_000),
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Asset download failed (${res.status})`);
  }

  const mime =
    opts.mime ??
    res.headers.get('content-type')?.split(';')[0]?.trim() ??
    mimeFromUrl(opts.sourceUrl) ??
    'application/octet-stream';
  const buffer = Buffer.from(await res.arrayBuffer());
  const path = `${opts.workspaceId}/${opts.runId}/${opts.nodeId}.${extensionForMime(mime)}`;

  const { error } = await supabase.storage.from(RUN_ASSETS_BUCKET).upload(path, buffer, {
    contentType: mime,
    upsert: true,
  });
  if (error) throw new Error(`Supabase upload failed: ${error.message}`);

  const { data } = supabase.storage.from(RUN_ASSETS_BUCKET).getPublicUrl(path);
  if (!data.publicUrl) throw new Error('Supabase did not return a public asset URL');
  return data.publicUrl;
}
