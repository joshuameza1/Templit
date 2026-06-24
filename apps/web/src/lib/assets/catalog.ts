import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ALLOWED_UPLOAD_MIMES,
  mediaKindFromMime,
  RUN_ASSETS_BUCKET,
  type MediaAssetKind,
} from '@/lib/assets/storage';

export type AssetCatalogCategory = 'uploads' | 'generations';

export interface CatalogAsset {
  id: string;
  url: string;
  mime: string;
  kind: MediaAssetKind;
  category: AssetCatalogCategory;
  fileName?: string;
  fileSize?: number;
  createdAt?: string;
  storagePath: string;
}

function mimeFromPath(path: string): string | undefined {
  const lower = path.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  return undefined;
}

function publicUrl(admin: SupabaseClient, path: string): string {
  const { data } = admin.storage.from(RUN_ASSETS_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

function isStorageFolder(entry: { id: string | null }): boolean {
  return entry.id === null;
}

async function listUploadAssets(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<CatalogAsset[]> {
  const uploadsPrefix = `${workspaceId}/uploads`;
  const { data: entries, error } = await admin.storage
    .from(RUN_ASSETS_BUCKET)
    .list(uploadsPrefix, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } });

  if (error) throw new Error(`Failed to list uploads: ${error.message}`);
  if (!entries) return [];

  const assets: CatalogAsset[] = [];

  const pushFile = (
    file: {
      name: string;
      metadata?: Record<string, unknown> | null;
      created_at?: string | null;
    },
    storagePath: string,
    assetId: string,
    createdAt?: string | null,
  ) => {
    const mime =
      (typeof file.metadata?.mimetype === 'string' ? file.metadata.mimetype : undefined) ??
      mimeFromPath(file.name);
    if (!mime || !ALLOWED_UPLOAD_MIMES.has(mime)) return;
    const kind = mediaKindFromMime(mime);
    if (!kind) return;

    assets.push({
      id: assetId,
      url: publicUrl(admin, storagePath),
      mime,
      kind,
      category: 'uploads',
      fileName: file.name,
      fileSize:
        file.metadata && typeof file.metadata.size === 'number' ? file.metadata.size : undefined,
      createdAt: file.created_at ?? createdAt ?? undefined,
      storagePath,
    });
  };

  for (const entry of entries) {
    if (!entry.name) continue;

    // File sitting directly under uploads/ (legacy or flat layout).
    if (!isStorageFolder(entry)) {
      pushFile(entry, `${uploadsPrefix}/${entry.name}`, entry.name, entry.created_at);
      continue;
    }

    // Subfolder per upload batch (asset id).
    const folderPath = `${uploadsPrefix}/${entry.name}`;
    const { data: files, error: filesError } = await admin.storage
      .from(RUN_ASSETS_BUCKET)
      .list(folderPath, { limit: 20, sortBy: { column: 'created_at', order: 'desc' } });

    if (filesError) continue;
    if (!files) continue;

    for (const file of files) {
      if (!file.name || isStorageFolder(file)) continue;
      pushFile(file, `${folderPath}/${file.name}`, entry.name, entry.created_at);
    }
  }

  assets.sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });

  return assets;
}

async function listGenerationAssets(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<CatalogAsset[]> {
  const { data: topLevel, error } = await admin.storage
    .from(RUN_ASSETS_BUCKET)
    .list(workspaceId, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } });

  if (error) throw new Error(`Failed to list generations: ${error.message}`);
  if (!topLevel) return [];

  const assets: CatalogAsset[] = [];

  for (const entry of topLevel) {
    if (!entry.name || entry.name === 'uploads') continue;
    // Run folders are prefixes (id null); skip stray files at workspace root.
    if (!isStorageFolder(entry)) continue;

    const runPath = `${workspaceId}/${entry.name}`;
    const { data: files, error: filesError } = await admin.storage
      .from(RUN_ASSETS_BUCKET)
      .list(runPath, { limit: 50, sortBy: { column: 'created_at', order: 'desc' } });

    if (filesError || !files) continue;

    for (const file of files) {
      if (!file.name || isStorageFolder(file)) continue;
      const storagePath = `${runPath}/${file.name}`;
      const mime =
        (typeof file.metadata?.mimetype === 'string' ? file.metadata.mimetype : undefined) ??
        mimeFromPath(file.name);
      if (!mime || !ALLOWED_UPLOAD_MIMES.has(mime)) continue;
      const kind = mediaKindFromMime(mime);
      if (!kind) continue;

      assets.push({
        id: `${entry.name}/${file.name}`,
        url: publicUrl(admin, storagePath),
        mime,
        kind,
        category: 'generations',
        fileName: file.name,
        fileSize: typeof file.metadata?.size === 'number' ? file.metadata.size : undefined,
        createdAt: file.created_at ?? entry.created_at ?? undefined,
        storagePath,
      });
    }
  }

  assets.sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });

  return assets;
}

export async function listWorkspaceCatalogAssets(
  admin: SupabaseClient,
  workspaceId: string,
  category?: AssetCatalogCategory,
): Promise<CatalogAsset[]> {
  if (category === 'uploads') return listUploadAssets(admin, workspaceId);
  if (category === 'generations') return listGenerationAssets(admin, workspaceId);

  const [uploads, generations] = await Promise.all([
    listUploadAssets(admin, workspaceId),
    listGenerationAssets(admin, workspaceId),
  ]);
  return [...uploads, ...generations].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}
