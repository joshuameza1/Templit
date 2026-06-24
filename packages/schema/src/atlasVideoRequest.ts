import {
  routeAtlasVideoGeneration,
  validateAtlasVideoMedia,
  type AtlasVideoRequestParams,
  type KlingVideoElement,
} from './atlasRouting';
import type { WiredVideoMedia } from './videoModelFamilies';
import type { VideoModelVariant } from './videoModelFamilies';

export type { AtlasVideoRequestParams, KlingVideoElement };

/** @deprecated Use routeAtlasVideoGeneration from atlasRouting */
export function resolveAtlasVideoRequestParams(
  modelPath: string,
  params: Record<string, unknown>,
  media: WiredVideoMedia,
  variant: VideoModelVariant,
): AtlasVideoRequestParams {
  const familyKey = modelPath.replace(/\/[^/]+$/, '');
  void variant;
  return routeAtlasVideoGeneration(familyKey, params, media).body;
}

export { validateAtlasVideoMedia };
