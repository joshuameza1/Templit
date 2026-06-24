import type { ModelEntry } from './models';
import {
  catalogPathsFromImageVariants,
  routeAtlasImageGeneration,
} from './atlasRouting';

export type ImageModelVariant = 'text-to-image' | 'image-to-image';

export interface ImageModelVariants {
  textToImage?: string;
  imageToImage?: string;
}

/** Strip T2I/I2I/edit suffixes from an Atlas model path for family grouping. */
export function imageModelFamilyKey(modelPath: string): string {
  return modelPath
    .replace(
      /\/(text-to-image|image-to-image|edit|reference-to-image)(?:-[a-z0-9-]+)?$/i,
      '',
    )
    .replace(/\/sequential$/i, '')
    .replace(/-(text-to-image|image-to-image|edit)$/i, '');
}

/** Human label without variant suffix noise. */
export function imageModelFamilyLabel(displayName: string): string {
  return displayName
    .replace(/\s*[-·]?\s*(text[- ]to[- ]image|image[- ]to[- ]image)\s*$/i, '')
    .replace(/\s*\(.*\)\s*$/, '')
    .trim();
}

export function inferImageVariantFromPath(modelPath: string): ImageModelVariant {
  if (
    /\/image-to-image/i.test(modelPath) ||
    /\/edit/i.test(modelPath) ||
    /\/reference-to-image/i.test(modelPath)
  ) {
    return 'image-to-image';
  }
  return 'text-to-image';
}

export function inferImageVariantFromCategories(
  categories: string[] | null | undefined,
  modelPath: string,
): ImageModelVariant {
  const upper = (categories ?? []).map((c) => c.toUpperCase());
  if (upper.some((c) => c.includes('IMAGE-TO-IMAGE'))) return 'image-to-image';
  if (upper.some((c) => c.includes('TEXT-TO-IMAGE'))) return 'text-to-image';
  return inferImageVariantFromPath(modelPath);
}

/** Pick the Atlas model path for run time based on whether reference images are wired. */
export function resolveAtlasImageModelPath(modelPath: string, hasReferenceImages: boolean): string {
  if (!hasReferenceImages) {
    if (/\/edit/i.test(modelPath)) {
      return modelPath.replace(/\/edit[^/]*$/i, '/text-to-image');
    }
    if (/\/image-to-image/i.test(modelPath)) {
      return modelPath.replace(/\/image-to-image[^/]*$/i, '/text-to-image');
    }
    return modelPath;
  }

  if (/\/text-to-image/i.test(modelPath)) {
    return modelPath.replace(/\/text-to-image[^/]*$/i, '/edit');
  }
  if (/\/image-to-image/i.test(modelPath)) return modelPath;
  if (/\/edit/i.test(modelPath)) return modelPath;

  const family = imageModelFamilyKey(modelPath);
  return `${family}/edit`;
}

/** Resolve using catalog metadata when available, else atlas-routing.json. */
export function resolveImageModelForRun(
  modelPath: string,
  hasReferenceImages: boolean,
  variants?: ImageModelVariants,
): string {
  const familyKey = imageModelFamilyKey(modelPath);
  return routeAtlasImageGeneration(
    familyKey,
    hasReferenceImages,
    catalogPathsFromImageVariants(variants),
  ).modelPath;
}

export function imageVariantsFromEntry(entry: ModelEntry | undefined): ImageModelVariants | undefined {
  return entry?.imageVariants;
}
