import type { ModelEntry } from './models';

export type VideoModelVariant = 'text-to-video' | 'image-to-video' | 'reference-to-video';

export interface VideoModelVariants {
  textToVideo?: string;
  imageToVideo?: string;
  referenceToVideo?: string;
}

export interface WiredVideoMedia {
  images: string[];
  videos: string[];
  audios: string[];
}

/** Strip T2V / I2V / reference suffixes from an Atlas model path. */
export function videoModelFamilyKey(modelPath: string): string {
  return modelPath
    .replace(/\/(text-to-video|image-to-video|reference-to-video)(?:-[a-z0-9-]+)?$/i, '')
    .replace(/-(text-to-video|image-to-video|reference-to-video)$/i, '');
}

export function isSeedanceFamily(familyKey: string): boolean {
  return familyKey.startsWith('bytedance/seedance');
}

export function isKlingV3Family(familyKey: string): boolean {
  return /kling-v3\.0/i.test(familyKey);
}

export function inferVideoVariantFromPath(modelPath: string): VideoModelVariant {
  if (/\/reference-to-video/i.test(modelPath)) return 'reference-to-video';
  if (/\/image-to-video/i.test(modelPath)) return 'image-to-video';
  return 'text-to-video';
}

export function inferVideoVariantFromCategories(
  categories: string[] | null | undefined,
  modelPath: string,
): VideoModelVariant {
  const upper = (categories ?? []).map((c) => c.toUpperCase());
  if (upper.some((c) => c.includes('REFERENCE'))) return 'reference-to-video';
  if (upper.some((c) => c.includes('IMAGE-TO-VIDEO'))) return 'image-to-video';
  if (upper.some((c) => c.includes('TEXT-TO-VIDEO'))) return 'text-to-video';
  return inferVideoVariantFromPath(modelPath);
}

export function resolveAtlasVideoModelPath(
  modelPath: string,
  variant: VideoModelVariant,
): string {
  const family = videoModelFamilyKey(modelPath);
  const suffix =
    variant === 'reference-to-video'
      ? 'reference-to-video'
      : variant === 'image-to-video'
        ? 'image-to-video'
        : 'text-to-video';
  return `${family}/${suffix}`;
}

export function resolveVideoModelForRun(
  modelPath: string,
  variant: VideoModelVariant,
  variants?: VideoModelVariants,
): string {
  if (variant === 'reference-to-video') {
    return variants?.referenceToVideo ?? resolveAtlasVideoModelPath(modelPath, variant);
  }
  if (variant === 'image-to-video') {
    return variants?.imageToVideo ?? resolveAtlasVideoModelPath(modelPath, variant);
  }
  return variants?.textToVideo ?? resolveAtlasVideoModelPath(modelPath, variant);
}

export function videoVariantsFromEntry(entry: ModelEntry | undefined): VideoModelVariants | undefined {
  return entry?.videoVariants;
}
