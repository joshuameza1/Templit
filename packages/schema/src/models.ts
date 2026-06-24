/** Credential / routing provider ids (workspace vault keys). */
export const ProviderId = {
  AtlasCloud: 'atlas-cloud',
  Higgsfield: 'higgsfield',
} as const;

export type ProviderId = (typeof ProviderId)[keyof typeof ProviderId];

export type ModelSource = 'api' | 'higgsfield';

/** UI toggle value on nodes — maps to `ModelSource`. */
export type ModelSourceFilter = 'api' | 'higgsfield';

import type { AtlasModelPricing } from './atlasPricing';

export interface ModelEntry {
  /** Unified id: `provider:model` — stored on nodes as `params.model`. */
  id: string;
  provider: ProviderId;
  model: string;
  label: string;
  source: ModelSource;
  kind: 'text' | 'image' | 'video';
  description?: string;
  /** Atlas Cloud pricing metadata (when loaded from live catalog). */
  atlas?: AtlasModelPricing;
  /** When a catalog entry represents a T2I/I2I family, store both Atlas paths. */
  imageVariants?: {
    textToImage?: string;
    imageToImage?: string;
  };
  /** When a catalog entry represents a video family, store Atlas variant paths. */
  videoVariants?: {
    textToVideo?: string;
    imageToVideo?: string;
    referenceToVideo?: string;
  };
}

/** Cheap Atlas default when no model is selected on Assistant nodes. */
export const DEFAULT_ATLAS_LLM_MODEL = 'google/gemini-2.0-flash-lite';

export function defaultAssistantModelRef(): string {
  return formatModelRef(ProviderId.AtlasCloud, DEFAULT_ATLAS_LLM_MODEL);
}

export const ATLAS_CLOUD_IMAGE_MODELS = [
  { id: 'seedream-3.0', label: 'Seedream 3.0' },
  { id: 'atlascloud/qwen-image/text-to-image', label: 'Qwen Image' },
  { id: 'google/nano-banana-2/text-to-image', label: 'Nano Banana 2' },
] as const;

export const ATLAS_CLOUD_VIDEO_MODELS = [
  { id: 'kling-v2.0', label: 'Kling 2.0' },
  { id: 'luma-dream-machine', label: 'Luma Dream Machine' },
  { id: 'minimax/hailuo-02/text-to-video', label: 'Hailuo 02' },
] as const;

/** Cloud image models (expand as API providers are wired). */
export const IMAGE_API_MODELS: ReadonlyArray<{ id: string; label: string; provider: ProviderId }> =
  ATLAS_CLOUD_IMAGE_MODELS.map((m) => ({
    ...m,
    provider: ProviderId.AtlasCloud,
  }));

export const VIDEO_API_MODELS: ReadonlyArray<{ id: string; label: string; provider: ProviderId }> =
  ATLAS_CLOUD_VIDEO_MODELS.map((m) => ({
    ...m,
    provider: ProviderId.AtlasCloud,
  }));

export function formatModelRef(provider: ProviderId, model: string): string {
  return `${provider}:${model}`;
}

export function parseModelRef(ref: string): { provider: ProviderId; model: string } | null {
  const idx = ref.indexOf(':');
  if (idx <= 0) return null;
  const provider = ref.slice(0, idx);
  const model = ref.slice(idx + 1);
  if (!model) return null;
  if (provider !== ProviderId.AtlasCloud && provider !== ProviderId.Higgsfield) {
    return null;
  }
  return { provider, model };
}

export function imageApiModelEntries(): ModelEntry[] {
  return IMAGE_API_MODELS.map((m) => ({
    id: formatModelRef(m.provider, m.id),
    provider: m.provider,
    model: m.id,
    label: m.label,
    source: 'api',
    kind: 'image',
    description: 'Atlas Cloud — billed to your wallet',
  }));
}

export function videoApiModelEntries(): ModelEntry[] {
  return VIDEO_API_MODELS.map((m) => ({
    id: formatModelRef(m.provider, m.id),
    provider: m.provider,
    model: m.id,
    label: m.label,
    source: 'api',
    kind: 'video',
    description: 'Atlas Cloud — billed to your wallet',
  }));
}

export function modelSourceFromFilter(filter: ModelSourceFilter): ModelSource {
  return filter === 'higgsfield' ? 'higgsfield' : 'api';
}

export function filterModelsBySource(models: ModelEntry[], filter: ModelSourceFilter): ModelEntry[] {
  const source = modelSourceFromFilter(filter);
  return models.filter((m) => m.source === source);
}

export function inferModelSourceFilter(modelId: string): ModelSourceFilter {
  const parsed = parseModelRef(modelId);
  if (parsed?.provider === ProviderId.Higgsfield) return 'higgsfield';
  return 'api';
}

export function getModelEntryById(id: string, extras: ModelEntry[] = []): ModelEntry | null {
  const all = [...imageApiModelEntries(), ...videoApiModelEntries(), ...extras];
  return all.find((m) => m.id === id) ?? null;
}
