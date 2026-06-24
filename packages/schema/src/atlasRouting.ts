import routingConfig from './atlas-routing.json';
import type { WiredVideoMedia } from './videoModelFamilies';
import { parseVideoAspectRatio, parseVideoResolution, readVideoDurationSeconds } from './videoGeneration';

export interface KlingVideoElement {
  element_name: string;
  reference_type: 'image_refer' | 'video_refer';
  frontal_image?: string;
  refer_images?: string[];
  refer_videos?: string[];
}

export interface AtlasVideoRequestParams {
  duration?: number;
  aspect_ratio?: string;
  ratio?: string;
  resolution?: string;
  image?: string;
  last_image?: string;
  end_image?: string;
  reference_images?: string[];
  reference_videos?: string[];
  reference_audios?: string[];
  elements?: KlingVideoElement[];
  generate_audio?: boolean;
  sound?: boolean;
}

// ─── Config types ───────────────────────────────────────────────────────────

export type AtlasInputSlot =
  | 'startFrame'
  | 'endFrame'
  | 'referenceImages'
  | 'referenceVideos'
  | 'referenceAudios'
  | 'allImages';

export interface AtlasMatchConfig {
  require?: AtlasInputSlot[];
  anyPresent?: AtlasInputSlot[];
  nonePresent?: AtlasInputSlot[];
}

export interface AtlasRouteRule {
  when?: { present?: AtlasInputSlot; anyPresent?: AtlasInputSlot[] };
  require?: AtlasInputSlot[];
  requireAny?: AtlasInputSlot[];
  error: string;
}

export interface AtlasVideoEndpointConfig {
  id: string;
  suffix: string;
  priority: number;
  match: AtlasMatchConfig;
  fields: Record<string, string>;
  rules?: AtlasRouteRule[];
}

export interface AtlasVideoFamilyConfig {
  familyKey: string;
  label: string;
  curated?: boolean;
  features: {
    audioReferences: boolean;
    defaultPorts: { imageInputs: number; videoInputs: number; audioInputs: number };
  };
  params: {
    aspect: { field: string; autoValue?: string; exclude?: string[] };
    generatedAudio: { field: string; defaultOn: boolean };
    duration: { allowed: number[]; default: number };
  };
  endpoints: AtlasVideoEndpointConfig[];
}

export interface AtlasImageEndpointConfig {
  id: string;
  suffix: string;
  priority: number;
  match: AtlasMatchConfig;
  altSuffixes?: string[];
}

export interface AtlasImageFamilyConfig {
  familyKey: string;
  label: string;
  curated?: boolean;
  params?: { style?: string };
  endpoints: AtlasImageEndpointConfig[];
}

export interface AtlasRoutingConfig {
  version: number;
  videoFamilies: AtlasVideoFamilyConfig[];
  imageFamilies: AtlasImageFamilyConfig[];
}

export const ATLAS_ROUTING: AtlasRoutingConfig = routingConfig as AtlasRoutingConfig;

// ─── Normalized inputs ──────────────────────────────────────────────────────

/** Semantic video inputs after mapping canvas ports to API roles. */
export interface NormalizedVideoInputs {
  startFrame?: string;
  endFrame?: string;
  referenceImages: string[];
  referenceVideos: string[];
  referenceAudios: string[];
}

export function normalizeVideoInputs(media: WiredVideoMedia): NormalizedVideoInputs {
  return {
    startFrame: media.images[0],
    endFrame: media.images[1],
    referenceImages: media.images.slice(2),
    referenceVideos: media.videos,
    referenceAudios: media.audios,
  };
}

export function allImagesFromInputs(inputs: NormalizedVideoInputs): string[] {
  const out: string[] = [];
  if (inputs.startFrame) out.push(inputs.startFrame);
  if (inputs.endFrame) out.push(inputs.endFrame);
  out.push(...inputs.referenceImages);
  return out;
}

// ─── Config lookups ─────────────────────────────────────────────────────────

export function getAtlasVideoFamilyConfig(familyKey: string): AtlasVideoFamilyConfig | undefined {
  return ATLAS_ROUTING.videoFamilies.find((f) => f.familyKey === familyKey);
}

export function getAtlasImageFamilyConfig(familyKey: string): AtlasImageFamilyConfig | undefined {
  return ATLAS_ROUTING.imageFamilies.find((f) => f.familyKey === familyKey);
}

export function curatedAtlasVideoFamilies(): ReadonlyArray<{ familyKey: string; label: string }> {
  return ATLAS_ROUTING.videoFamilies
    .filter((f) => f.curated)
    .map((f) => ({ familyKey: f.familyKey, label: f.label }));
}

export function curatedAtlasImageFamilies(): ReadonlyArray<{ familyKey: string; label: string }> {
  return ATLAS_ROUTING.imageFamilies
    .filter((f) => f.curated)
    .map((f) => ({ familyKey: f.familyKey, label: f.label }));
}

export function videoFamilySupportsAudioReferences(familyKey: string): boolean {
  return getAtlasVideoFamilyConfig(familyKey)?.features.audioReferences ?? false;
}

/** @deprecated Use videoFamilySupportsAudioReferences */
export const videoModelSupportsAudioReferences = videoFamilySupportsAudioReferences;

export function defaultVideoApiInputPortsFromConfig(familyKey: string): {
  imageInputs: number;
  videoInputs: number;
  audioInputs: number;
} {
  const ports = getAtlasVideoFamilyConfig(familyKey)?.features.defaultPorts;
  return ports ?? { imageInputs: 3, videoInputs: 1, audioInputs: 1 };
}

/** @deprecated Use defaultVideoApiInputPortsFromConfig */
export const defaultVideoApiInputPorts = defaultVideoApiInputPortsFromConfig;

export function inferVideoVariantFromMedia(
  familyKey: string,
  media: WiredVideoMedia,
): 'text-to-video' | 'image-to-video' | 'reference-to-video' {
  return selectAtlasVideoEndpoint(familyKey, media).endpoint.id as
    | 'text-to-video'
    | 'image-to-video'
    | 'reference-to-video';
}

export function allowedDurationSecondsForFamily(familyKey: string): readonly number[] {
  const allowed = getAtlasVideoFamilyConfig(familyKey)?.params.duration.allowed;
  if (allowed?.length) return allowed;
  return [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
}

// ─── Match engine ───────────────────────────────────────────────────────────

function slotCount(slot: AtlasInputSlot, inputs: NormalizedVideoInputs): number {
  switch (slot) {
    case 'startFrame':
      return inputs.startFrame ? 1 : 0;
    case 'endFrame':
      return inputs.endFrame ? 1 : 0;
    case 'referenceImages':
      return inputs.referenceImages.length;
    case 'referenceVideos':
      return inputs.referenceVideos.length;
    case 'referenceAudios':
      return inputs.referenceAudios.length;
    case 'allImages':
      return allImagesFromInputs(inputs).length;
    default:
      return 0;
  }
}

function slotPresent(slot: AtlasInputSlot, inputs: NormalizedVideoInputs): boolean {
  return slotCount(slot, inputs) > 0;
}

function imageSlotPresent(slot: 'referenceImages', hasReferenceImages: boolean): boolean {
  return slot === 'referenceImages' ? hasReferenceImages : false;
}

function matchConfig(
  match: AtlasMatchConfig,
  inputs: NormalizedVideoInputs,
  imageMode = false,
  hasReferenceImages = false,
): boolean {
  if (match.require) {
    for (const slot of match.require) {
      if (imageMode) {
        if (slot !== 'referenceImages' || !hasReferenceImages) return false;
      } else if (!slotPresent(slot, inputs)) {
        return false;
      }
    }
  }

  if (match.anyPresent) {
    const any = match.anyPresent.some((slot) =>
      imageMode ? imageSlotPresent(slot as 'referenceImages', hasReferenceImages) : slotPresent(slot, inputs),
    );
    if (!any) return false;
  }

  if (match.nonePresent) {
    for (const slot of match.nonePresent) {
      if (imageMode) {
        if (slot === 'referenceImages' && hasReferenceImages) return false;
      } else if (slotPresent(slot, inputs)) {
        return false;
      }
    }
  }

  return true;
}

function runRules(rules: AtlasRouteRule[] | undefined, inputs: NormalizedVideoInputs): void {
  for (const rule of rules ?? []) {
    if (rule.when?.present && !slotPresent(rule.when.present, inputs)) continue;
    if (rule.when?.anyPresent && !rule.when.anyPresent.some((s) => slotPresent(s, inputs))) {
      continue;
    }

    if (rule.require && !rule.require.every((s) => slotPresent(s, inputs))) {
      throw new Error(rule.error);
    }
    if (rule.requireAny && !rule.requireAny.some((s) => slotPresent(s, inputs))) {
      throw new Error(rule.error);
    }
    if (rule.when && !rule.require && !rule.requireAny) {
      throw new Error(rule.error);
    }
  }
}

// ─── Kling elements builder ─────────────────────────────────────────────────

const KLING_MAX_ELEMENTS = 6;

function buildKlingImageElement(url: string, index: number): KlingVideoElement {
  return {
    element_name: `Reference ${index}`,
    reference_type: 'image_refer',
    frontal_image: url,
    refer_images: [url],
  };
}

function buildKlingVideoElement(url: string, index: number): KlingVideoElement {
  return {
    element_name: `Reference ${index}`,
    reference_type: 'video_refer',
    refer_videos: [url],
  };
}

function buildKlingElements(inputs: NormalizedVideoInputs): KlingVideoElement[] {
  const elements: KlingVideoElement[] = [];
  let refIndex = 1;

  for (const url of inputs.referenceImages) {
    if (elements.length >= KLING_MAX_ELEMENTS) break;
    elements.push(buildKlingImageElement(url, refIndex++));
  }

  for (const url of inputs.referenceVideos) {
    if (elements.length >= KLING_MAX_ELEMENTS) break;
    elements.push(buildKlingVideoElement(url, refIndex++));
  }

  return elements;
}

// ─── Video routing ──────────────────────────────────────────────────────────

export interface AtlasVideoRouteResult {
  endpointId: string;
  modelPath: string;
  body: AtlasVideoRequestParams;
}

function resolveFieldValue(
  source: string,
  inputs: NormalizedVideoInputs,
): string | string[] | KlingVideoElement[] | undefined {
  switch (source) {
    case 'startFrame':
      return inputs.startFrame;
    case 'endFrame':
      return inputs.endFrame;
    case 'referenceImages':
      return inputs.referenceImages.length > 0 ? inputs.referenceImages : undefined;
    case 'referenceVideos':
      return inputs.referenceVideos.length > 0 ? inputs.referenceVideos : undefined;
    case 'referenceAudios':
      return inputs.referenceAudios.length > 0 ? inputs.referenceAudios : undefined;
    case 'allImages': {
      const all = allImagesFromInputs(inputs);
      return all.length > 0 ? all : undefined;
    }
    case 'klingElements': {
      const elements = buildKlingElements(inputs);
      return elements.length > 0 ? elements : undefined;
    }
    default:
      return undefined;
  }
}

function buildCommonVideoParams(
  family: AtlasVideoFamilyConfig,
  nodeParams: Record<string, unknown>,
): AtlasVideoRequestParams {
  const duration = readVideoDurationSeconds(nodeParams, family.familyKey);
  const aspect = parseVideoAspectRatio(nodeParams.aspectRatio, 'api');
  const resolution = parseVideoResolution(nodeParams.videoResolution, family.familyKey);
  const generateAudio = nodeParams.generateAudio !== false;

  const out: AtlasVideoRequestParams = { duration, resolution };

  const aspectField = family.params.aspect.field;
  if (aspectField === 'ratio') {
    out.ratio = aspect === 'auto' ? (family.params.aspect.autoValue ?? 'adaptive') : aspect;
  } else if (aspectField === 'aspect_ratio') {
    const exclude = new Set(family.params.aspect.exclude ?? []);
    if (!exclude.has(aspect)) out.aspect_ratio = aspect;
  }

  const audioField = family.params.generatedAudio.field;
  if (audioField === 'generate_audio') out.generate_audio = generateAudio;
  if (audioField === 'sound') out.sound = generateAudio;

  return out;
}

function applyEndpointFields(
  body: AtlasVideoRequestParams,
  endpoint: AtlasVideoEndpointConfig,
  inputs: NormalizedVideoInputs,
): void {
  for (const [apiField, source] of Object.entries(endpoint.fields)) {
    const value = resolveFieldValue(source, inputs);
    if (value === undefined) continue;

    if (apiField === 'elements' && Array.isArray(value)) {
      body.elements = value as KlingVideoElement[];
    } else if (Array.isArray(value)) {
      (body as Record<string, unknown>)[apiField] = value;
    } else if (typeof value === 'string') {
      (body as Record<string, unknown>)[apiField] = value;
    }
  }
}

export function selectAtlasVideoEndpoint(
  familyKey: string,
  media: WiredVideoMedia,
): { family: AtlasVideoFamilyConfig; endpoint: AtlasVideoEndpointConfig; inputs: NormalizedVideoInputs } {
  const family = getAtlasVideoFamilyConfig(familyKey);
  if (!family) {
    throw new Error(`No Atlas routing config for video family "${familyKey}"`);
  }

  const inputs = normalizeVideoInputs(media);
  const sorted = [...family.endpoints].sort((a, b) => b.priority - a.priority);
  const endpoint =
    sorted.find((e) => matchConfig(e.match, inputs)) ??
    family.endpoints.find((e) => e.id === 'text-to-video');

  if (!endpoint) {
    throw new Error(`No matching Atlas endpoint for ${familyKey}`);
  }

  return { family, endpoint, inputs };
}

function endpointModelPath(
  familyKey: string,
  endpoint: AtlasVideoEndpointConfig,
  catalogSuffixes?: Partial<Record<string, string>>,
): string {
  const catalogPath = catalogSuffixes?.[endpoint.id];
  if (catalogPath) return catalogPath;
  return `${familyKey}/${endpoint.suffix}`;
}

export function routeAtlasVideoGeneration(
  familyKey: string,
  nodeParams: Record<string, unknown>,
  media: WiredVideoMedia,
  catalogPaths?: Partial<Record<string, string>>,
): AtlasVideoRouteResult {
  const { family, endpoint, inputs } = selectAtlasVideoEndpoint(familyKey, media);

  runRules(endpoint.rules, inputs);

  const body = buildCommonVideoParams(family, nodeParams);
  applyEndpointFields(body, endpoint, inputs);

  return {
    endpointId: endpoint.id,
    modelPath: endpointModelPath(familyKey, endpoint, catalogPaths),
    body,
  };
}

/** @deprecated Use routeAtlasVideoGeneration */
export function validateAtlasVideoMedia(
  modelPath: string,
  _variant: string,
  media: WiredVideoMedia,
  familyKey?: string,
): void {
  const family = familyKey ?? modelPath.replace(/\/[^/]+$/, '');
  const { endpoint, inputs } = selectAtlasVideoEndpoint(family, media);
  runRules(endpoint.rules, inputs);
}

// ─── Image routing ──────────────────────────────────────────────────────────

export interface AtlasImageRouteResult {
  endpointId: string;
  modelPath: string;
}

function selectAtlasImageEndpoint(
  familyKey: string,
  hasReferenceImages: boolean,
): { family: AtlasImageFamilyConfig; endpoint: AtlasImageEndpointConfig } {
  const family = getAtlasImageFamilyConfig(familyKey);
  if (!family) {
    throw new Error(`No Atlas routing config for image family "${familyKey}"`);
  }

  const sorted = [...family.endpoints].sort((a, b) => b.priority - a.priority);
  const endpoint = sorted.find((e) => matchConfig(e.match, {} as NormalizedVideoInputs, true, hasReferenceImages));

  if (!endpoint) {
    throw new Error(`No matching Atlas image endpoint for ${familyKey}`);
  }

  return { family, endpoint };
}

export function resolveAtlasImageModelPathFromConfig(
  familyKey: string,
  endpoint: AtlasImageEndpointConfig,
  catalogPaths?: Partial<Record<string, string>>,
): string {
  const catalogPath = catalogPaths?.[endpoint.id];
  if (catalogPath) return catalogPath;

  const suffixes = [endpoint.suffix, ...(endpoint.altSuffixes ?? [])];
  return `${familyKey}/${suffixes[0]}`;
}

export function routeAtlasImageGeneration(
  familyKey: string,
  hasReferenceImages: boolean,
  catalogPaths?: Partial<Record<string, string>>,
): AtlasImageRouteResult {
  const { endpoint } = selectAtlasImageEndpoint(familyKey, hasReferenceImages);
  return {
    endpointId: endpoint.id,
    modelPath: resolveAtlasImageModelPathFromConfig(familyKey, endpoint, catalogPaths),
  };
}

/** Map catalog videoVariants object to endpoint id paths. */
export function catalogPathsFromVideoVariants(variants?: {
  textToVideo?: string;
  imageToVideo?: string;
  referenceToVideo?: string;
}): Partial<Record<string, string>> {
  if (!variants) return {};
  return {
    'text-to-video': variants.textToVideo,
    'image-to-video': variants.imageToVideo,
    'reference-to-video': variants.referenceToVideo,
  };
}

/** Map catalog imageVariants object to endpoint id paths. */
export function catalogPathsFromImageVariants(variants?: {
  textToImage?: string;
  imageToImage?: string;
}): Partial<Record<string, string>> {
  if (!variants) return {};
  return {
    'text-to-image': variants.textToImage,
    'image-to-image': variants.imageToImage,
  };
}
