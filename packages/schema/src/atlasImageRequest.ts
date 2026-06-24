import {
  inferAspectFromDimensions,
  parseImageAspectRatio,
  parseImageResolutionTier,
  type ImageAspectRatio,
  type ImageResolutionTier,
} from './imageGeneration';
import { imageModelFamilyKey } from './imageModelFamilies';

export interface AtlasImageRequestParams {
  /** OpenAI-style size string, e.g. `1024x1024` or `auto`. */
  size?: string;
  /** Google Nano Banana aspect ratio, e.g. `16:9`. */
  aspect_ratio?: string;
  /** Google Nano Banana resolution tier: `1k`, `2k`, or `4k`. */
  resolution?: string;
  /** Approximate dimensions for pricing / UI labels. */
  width?: number;
  height?: number;
}

const TIER_LONG_EDGE: Record<Exclude<ImageResolutionTier, 'default'>, number> = {
  '1K': 1024,
  '2K': 2048,
  '4K': 4096,
};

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

function tierToAtlasResolution(tier: Exclude<ImageResolutionTier, 'default'>): string {
  return tier.toLowerCase();
}

function snapDim(value: number, min = 512): number {
  return Math.max(min, Math.round(value / 16) * 16);
}

function displayDimensions(
  aspect: Exclude<ImageAspectRatio, 'auto'>,
  tier: Exclude<ImageResolutionTier, 'default'>,
): { width: number; height: number } {
  const [aw, ah] = ASPECT_VALUES[aspect];
  const landscape = aw >= ah;
  const longEdge = TIER_LONG_EDGE[tier];
  const width = snapDim(landscape ? longEdge : (longEdge * aw) / ah);
  const height = snapDim(landscape ? (longEdge * ah) / aw : longEdge);
  return { width, height };
}

function parseSizeWxH(size: string): { width: number; height: number } {
  const [w, h] = size.split('x').map(Number);
  return { width: w || 1024, height: h || 1024 };
}

/** Map UI aspect to OpenAI GPT Image discrete sizes (1K only). */
function gptImageSize(aspect: Exclude<ImageAspectRatio, 'auto'>): string {
  switch (aspect) {
    case '1:1':
      return '1024x1024';
    case '9:16':
    case '3:4':
      return '1024x1536';
    case '16:9':
    case '4:3':
      return '1536x1024';
    default:
      return '1024x1024';
  }
}

function resolveEffectiveAspect(
  params: Record<string, unknown>,
): ImageAspectRatio {
  const aspect = parseImageAspectRatio(params.aspectRatio, 'api');
  if (aspect !== 'auto') return aspect;
  return inferAspectFromDimensions(Number(params.width) || 1024, Number(params.height) || 1024);
}

function isNanoBananaFamily(family: string): boolean {
  return family.startsWith('google/nano-banana');
}

function isGptImageFamily(family: string): boolean {
  return family.startsWith('openai/gpt-image');
}

/**
 * Build Atlas generateImage body fields from node params and model path.
 * Nano Banana models use aspect_ratio + resolution; GPT Image models use size.
 */
export function resolveAtlasImageRequestParams(
  modelPath: string,
  params: Record<string, unknown>,
): AtlasImageRequestParams {
  const family = imageModelFamilyKey(modelPath);
  const tierRaw = parseImageResolutionTier(params.resolutionTier, 'api');
  const tier: Exclude<ImageResolutionTier, 'default'> = tierRaw === 'default' ? '1K' : tierRaw;
  const aspect = resolveEffectiveAspect(params);

  if (isNanoBananaFamily(family)) {
    const out: AtlasImageRequestParams = {
      resolution: tierToAtlasResolution(tier),
    };
    if (aspect !== 'auto') {
      out.aspect_ratio = aspect;
      const dims = displayDimensions(aspect, tier);
      out.width = dims.width;
      out.height = dims.height;
    } else {
      const long = TIER_LONG_EDGE[tier];
      out.width = long;
      out.height = long;
    }
    return out;
  }

  if (isGptImageFamily(family)) {
    if (aspect === 'auto' || tier !== '1K') {
      const long = TIER_LONG_EDGE[tier];
      return { size: 'auto', width: long, height: long };
    }
    const size = gptImageSize(aspect);
    const { width, height } = parseSizeWxH(size);
    return { size, width, height };
  }

  const effectiveAspect: Exclude<ImageAspectRatio, 'auto'> =
    aspect === 'auto' ? '1:1' : aspect;
  const dims = displayDimensions(effectiveAspect, tier);
  return {
    size: `${dims.width}x${dims.height}`,
    width: dims.width,
    height: dims.height,
  };
}
