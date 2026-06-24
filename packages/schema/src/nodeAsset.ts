import type { GenerationJobMeta } from './generationMeta';
import {
  GENERATIONS_PARAM,
  GENERATION_INDEX_PARAM,
  readActiveGenerationOutput,
  readGenerations,
  type NodeGeneration,
} from './generationHistory';

export const NODE_ASSET_PARAM = 'asset';

export type MediaAssetKind = 'image' | 'video' | 'audio';

export interface NodeStoredAsset {
  url: string;
  mime: string;
  kind: MediaAssetKind;
  savedAt: string;
  meta?: GenerationJobMeta;
}

function isStoredAsset(value: unknown): value is NodeStoredAsset {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as NodeStoredAsset).url === 'string' &&
    typeof (value as NodeStoredAsset).mime === 'string' &&
    ((value as NodeStoredAsset).kind === 'image' ||
      (value as NodeStoredAsset).kind === 'video' ||
      (value as NodeStoredAsset).kind === 'audio') &&
    typeof (value as NodeStoredAsset).savedAt === 'string'
  );
}

/** Read legacy generation-history entry as a single asset (migration). */
function assetFromLegacyGenerations(
  params: Record<string, unknown>,
  expectedKind: MediaAssetKind,
): NodeStoredAsset | null {
  const items = readGenerations(params);
  if (items.length === 0) return null;
  const index =
    typeof params[GENERATION_INDEX_PARAM] === 'number'
      ? Math.max(0, Math.min(items.length - 1, params[GENERATION_INDEX_PARAM] as number))
      : items.length - 1;
  const entry = items[index];
  if (!entry) return null;
  return generationEntryToAsset(entry, expectedKind);
}

export function generationEntryToAsset(
  entry: NodeGeneration,
  expectedKind: MediaAssetKind,
): NodeStoredAsset | null {
  const portKey = expectedKind;
  const portValue = entry.output[portKey];
  if (!portValue || typeof portValue !== 'object' || portValue === null) return null;
  const url = (portValue as { url?: string }).url;
  const mime = (portValue as { mime?: string }).mime;
  if (typeof url !== 'string' || !url) return null;
  const defaultMime =
    expectedKind === 'video' ? 'video/mp4' : expectedKind === 'audio' ? 'audio/mpeg' : 'image/png';
  return {
    url,
    mime: typeof mime === 'string' ? mime : defaultMime,
    kind: expectedKind,
    savedAt: entry.savedAt,
    meta: entry.meta,
  };
}

export function readNodeAsset(
  params: Record<string, unknown>,
  expectedKind: MediaAssetKind,
): NodeStoredAsset | null {
  const raw = params[NODE_ASSET_PARAM];
  if (isStoredAsset(raw) && raw.kind === expectedKind) return raw;
  return assetFromLegacyGenerations(params, expectedKind);
}

export function nodeAssetToOutput(asset: NodeStoredAsset): Record<string, unknown> {
  const portValue = { kind: 'asset' as const, url: asset.url, mime: asset.mime };
  if (asset.kind === 'video') return { video: portValue };
  if (asset.kind === 'audio') return { audio: portValue };
  return { image: portValue };
}

export function buildNodeAssetParams(
  asset: NodeStoredAsset,
): Pick<Record<string, unknown>, typeof NODE_ASSET_PARAM> {
  return { [NODE_ASSET_PARAM]: asset };
}

export function clearNodeAssetParams(): Pick<
  Record<string, unknown>,
  typeof NODE_ASSET_PARAM | typeof GENERATIONS_PARAM | typeof GENERATION_INDEX_PARAM
> {
  return {
    [NODE_ASSET_PARAM]: undefined,
    [GENERATIONS_PARAM]: [],
    [GENERATION_INDEX_PARAM]: 0,
  };
}

export function readNodeAssetOutput(
  params: Record<string, unknown>,
  expectedKind: MediaAssetKind,
): Record<string, unknown> | undefined {
  const asset = readNodeAsset(params, expectedKind);
  if (asset) return nodeAssetToOutput(asset);
  const legacy = readActiveGenerationOutput(params);
  if (!legacy) return undefined;
  const key = expectedKind;
  if (legacy[key]) return { [key]: legacy[key] };
  return undefined;
}
