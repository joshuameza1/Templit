import type { ModelSourceFilter } from './models';

export type ImageAspectRatio =
  | 'auto'
  | '1:1'
  | '16:9'
  | '9:16'
  | '4:3'
  | '3:4'
  | '3:2'
  | '2:3'
  | '4:5'
  | '5:4'
  | '21:9';

export type ImageResolutionTier = 'default' | '1K' | '2K' | '4K';

import {
  HIGGSFIELD_IMAGE_ASPECT_OPTIONS,
  HIGGSFIELD_IMAGE_RESOLUTION_OPTIONS,
} from './higgsfieldImage';

export const IMAGE_ASPECT_OPTIONS: ReadonlyArray<{ value: ImageAspectRatio; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: '1:1', label: '1:1 Square' },
  { value: '16:9', label: '16:9 Landscape' },
  { value: '9:16', label: '9:16 Portrait' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
];

export const IMAGE_RESOLUTION_OPTIONS: ReadonlyArray<{ value: ImageResolutionTier; label: string }> = [
  { value: 'default', label: 'Default' },
  { value: '1K', label: '1K' },
  { value: '2K', label: '2K' },
  { value: '4K', label: '4K' },
];

const ASPECT_VALUES: Record<Exclude<ImageAspectRatio, 'auto'>, [number, number]> = {
  '1:1': [1, 1],
  '16:9': [16, 9],
  '9:16': [9, 16],
  '4:3': [4, 3],
  '3:4': [3, 4],
  '3:2': [3, 2],
  '2:3': [2, 3],
  '4:5': [4, 5],
  '5:4': [5, 4],
  '21:9': [21, 9],
};

const TIER_LONG_EDGE: Record<Exclude<ImageResolutionTier, 'default'>, number> = {
  '1K': 1024,
  '2K': 2048,
  '4K': 4096,
};

function snapDim(value: number, min = 512): number {
  return Math.max(min, Math.round(value / 16) * 16);
}

export function parseImageAspectRatio(raw: unknown, source: ModelSourceFilter): ImageAspectRatio {
  if (raw === 'auto' && source === 'api') return 'auto';
  if (typeof raw === 'string' && raw in ASPECT_VALUES) return raw as Exclude<ImageAspectRatio, 'auto'>;
  return source === 'api' ? 'auto' : '1:1';
}

export function parseImageResolutionTier(raw: unknown, _source: ModelSourceFilter): ImageResolutionTier {
  if (raw === 'default') return '1K';
  if (raw === '1K' || raw === '2K' || raw === '4K') return raw;
  return '1K';
}

export function inferAspectFromDimensions(width: number, height: number): Exclude<ImageAspectRatio, 'auto'> {
  const ratio = width / Math.max(1, height);
  let best: Exclude<ImageAspectRatio, 'auto'> = '1:1';
  let bestDiff = Infinity;
  for (const [aspect, [w, h]] of Object.entries(ASPECT_VALUES) as Array<
    [Exclude<ImageAspectRatio, 'auto'>, [number, number]]
  >) {
    const diff = Math.abs(Math.log(ratio / (w / h)));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = aspect;
    }
  }
  return best;
}

export function inferResolutionTier(width: number, height: number): Exclude<ImageResolutionTier, 'default'> {
  const long = Math.max(width, height);
  if (long <= 1280) return '1K';
  if (long <= 2560) return '2K';
  return '4K';
}

export interface ResolvedImageDimensions {
  width: number;
  height: number;
  /** When true, omit explicit size (Atlas uses model defaults). */
  useModelDefault: boolean;
}

export function resolveImageDimensions(
  params: Record<string, unknown>,
  source: ModelSourceFilter,
): ResolvedImageDimensions {
  const aspect = parseImageAspectRatio(params.aspectRatio, source);
  const tier = parseImageResolutionTier(params.resolutionTier, source);

  const effectiveAspect: Exclude<ImageAspectRatio, 'auto'> =
    aspect === 'auto'
      ? inferAspectFromDimensions(
          Number(params.width) || 1024,
          Number(params.height) || 1024,
        )
      : aspect;

  const effectiveTier: Exclude<ImageResolutionTier, 'default'> =
    tier === 'default' ? '1K' : tier;

  const [aw, ah] = ASPECT_VALUES[effectiveAspect];
  const landscape = aw >= ah;
  const longEdge = TIER_LONG_EDGE[effectiveTier];
  const width = snapDim(landscape ? longEdge : (longEdge * aw) / ah);
  const height = snapDim(landscape ? (longEdge * ah) / aw : longEdge);

  return { width, height, useModelDefault: false };
}

export function formatImageDimensionsLabel(resolved: ResolvedImageDimensions): string {
  if (resolved.useModelDefault) return 'Model default size';
  return `${resolved.width} × ${resolved.height}`;
}

export function imageSettingsUiForSource(source: ModelSourceFilter): {
  showAspectAuto: boolean;
  showResolutionDefault: boolean;
  showAdvanced: boolean;
} {
  if (source === 'api') {
    return { showAspectAuto: true, showResolutionDefault: false, showAdvanced: false };
  }
  return { showAspectAuto: false, showResolutionDefault: false, showAdvanced: false };
}

export function aspectOptionsForSource(
  source: ModelSourceFilter,
): ReadonlyArray<{ value: ImageAspectRatio; label: string }> {
  if (source === 'higgsfield') {
    return HIGGSFIELD_IMAGE_ASPECT_OPTIONS;
  }
  return IMAGE_ASPECT_OPTIONS.filter((o) => source === 'api' || o.value !== 'auto');
}

export function resolutionOptionsForSource(source: ModelSourceFilter) {
  if (source === 'higgsfield') {
    return HIGGSFIELD_IMAGE_RESOLUTION_OPTIONS;
  }
  return IMAGE_RESOLUTION_OPTIONS.filter((o) => o.value !== 'default');
}
