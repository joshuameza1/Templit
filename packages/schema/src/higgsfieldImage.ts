import { formatModelRef, ProviderId } from './models';
import type { ModelEntry } from './models';

/** Curated Higgsfield image models that support Cinema Studio Elements. */
export const HIGGSFIELD_IMAGE_MODELS = [
  { id: 'nano_banana_2', label: 'Nano Banana Pro' },
  { id: 'nano_banana_flash', label: 'Nano Banana 2' },
  { id: 'gpt_image_2', label: 'GPT Image 2' },
] as const;

export const HIGGSFIELD_IMAGE_ASPECT_OPTIONS = [
  { value: '1:1', label: '1:1 Square' },
  { value: '16:9', label: '16:9 Landscape' },
  { value: '9:16', label: '9:16 Portrait' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '3:2', label: '3:2' },
  { value: '2:3', label: '2:3' },
  { value: '4:5', label: '4:5' },
  { value: '5:4', label: '5:4' },
  { value: '21:9', label: '21:9' },
] as const;

export const HIGGSFIELD_IMAGE_RESOLUTION_OPTIONS = [
  { value: '1K', label: '1K' },
  { value: '2K', label: '2K' },
  { value: '4K', label: '4K' },
] as const;

export const DEFAULT_HIGGSFIELD_IMAGE_MODEL = 'nano_banana_2';

export function higgsfieldImageModelEntries(): ModelEntry[] {
  return HIGGSFIELD_IMAGE_MODELS.map((m) => ({
    id: formatModelRef(ProviderId.Higgsfield, m.id),
    provider: ProviderId.Higgsfield,
    model: m.id,
    label: m.label,
    source: 'higgsfield',
    kind: 'image' as const,
    ready: true,
    description: 'Higgsfield — billed to your Higgsfield account',
  }));
}

export function defaultHiggsfieldImageModelRef(): string {
  return formatModelRef(ProviderId.Higgsfield, DEFAULT_HIGGSFIELD_IMAGE_MODEL);
}

/** Map Templit resolution tier to Higgsfield CLI flag value. */
export function higgsfieldResolutionFlag(tier: string): string {
  switch (tier) {
    case '4K':
      return '4k';
    case '2K':
      return '2k';
    default:
      return '1k';
  }
}

/** Max reference images for a Higgsfield image model. */
export function maxImageReferencesForHiggsfieldModel(modelRef: string): number {
  const parsed = modelRef.includes(':') ? modelRef.split(':').slice(1).join(':') : modelRef;
  if (parsed === 'image_background_remover' || parsed === 'outpaint') return 1;
  return 4;
}
