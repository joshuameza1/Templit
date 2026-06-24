'use client';

import { apiFetch } from '@/lib/supabase/client';
import type { AssetCatalogCategory, CatalogAsset } from '@/lib/assets/catalog';

export async function fetchCatalogAssets(
  workspaceId: string,
  category: AssetCatalogCategory,
): Promise<CatalogAsset[]> {
  const res = await apiFetch(
    `/api/assets?workspaceId=${encodeURIComponent(workspaceId)}&category=${category}`,
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Failed to load assets');
  }
  return (data.assets ?? []) as CatalogAsset[];
}
