import {
  formatModelRef,
  imageModelFamilyKey,
  imageModelFamilyLabel,
  inferImageVariantFromCategories,
  ProviderId,
  type ModelEntry,
  type AtlasModelPricing,
  formatAtlasUsd,
} from '@templit/schema';

export type AtlasModelType = 'Image' | 'Text' | 'Video';

export interface AtlasCatalogModel {
  model: string;
  displayName: string;
  type: AtlasModelType;
  categories?: string[] | null;
  profile?: string;
  price?: {
    actual?: {
      base_price?: string;
      input_price?: string;
      output_price?: string;
    };
    origin?: {
      base_price?: string;
      input_price?: string;
      output_price?: string;
    };
  };
}

interface AtlasModelsResponse {
  data?: AtlasCatalogModel[];
}

const ATLAS_MODELS_URL = 'https://api.atlascloud.ai/api/v1/models';
const CACHE_MS = 15 * 60 * 1000;

const cache = new Map<AtlasModelType, { fetchedAt: number; models: AtlasCatalogModel[] }>();

function parsePrice(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function parseAtlasPricing(model: AtlasCatalogModel): AtlasModelPricing {
  const actual = model.price?.actual;
  return {
    pricePerGeneration: parsePrice(actual?.base_price),
    inputPricePerM: parsePrice(actual?.input_price),
    outputPricePerM: parsePrice(actual?.output_price),
    categories: model.categories ?? undefined,
  };
}

function categoryMatches(categories: string[] | null | undefined, target: string): boolean {
  return (categories ?? []).some((c) => c.toUpperCase().includes(target));
}

export function filterAtlasCatalogForKind(
  models: AtlasCatalogModel[],
  kind: 'text' | 'image' | 'video',
): AtlasCatalogModel[] {
  if (kind === 'image') {
    return models.filter(
      (m) =>
        categoryMatches(m.categories, 'TEXT-TO-IMAGE') ||
        categoryMatches(m.categories, 'IMAGE-TO-IMAGE'),
    );
  }
  if (kind === 'video') {
    return models.filter((m) => categoryMatches(m.categories, 'TEXT-TO-VIDEO'));
  }
  return models.filter((m) => {
    const pricing = parseAtlasPricing(m);
    return (
      pricing.inputPricePerM !== undefined &&
      pricing.outputPricePerM !== undefined &&
      pricing.inputPricePerM + pricing.outputPricePerM > 0
    );
  });
}

function atlasSortPrice(model: AtlasCatalogModel, kind: 'text' | 'image' | 'video'): number {
  const p = parseAtlasPricing(model);
  if (kind === 'text') {
    return (p.inputPricePerM ?? 999) + (p.outputPricePerM ?? 999);
  }
  return p.pricePerGeneration ?? 999;
}

interface ImageFamilyAcc {
  label: string;
  t2i?: AtlasCatalogModel;
  i2i?: AtlasCatalogModel;
}

function variantPreferenceRank(modelPath: string): number {
  let score = 0;
  if (/developer/i.test(modelPath)) score += 20;
  if (/ultra|sequential|reference|lora|max|plus/i.test(modelPath)) score += 10;
  return score;
}

function pickPreferredVariant(
  current: AtlasCatalogModel | undefined,
  next: AtlasCatalogModel,
): AtlasCatalogModel {
  if (!current) return next;
  const curRank = variantPreferenceRank(current.model);
  const nextRank = variantPreferenceRank(next.model);
  if (nextRank !== curRank) return nextRank < curRank ? next : current;
  return next.model.length < current.model.length ? next : current;
}

function imageFamiliesToEntries(families: Map<string, ImageFamilyAcc>): ModelEntry[] {
  const entries: ModelEntry[] = [];

  for (const [, fam] of families) {
    const primary = fam.t2i ?? fam.i2i;
    if (!primary) continue;

    const pricing = parseAtlasPricing(primary);
    const priceHint =
      pricing.pricePerGeneration !== undefined
        ? ` · ${formatAtlasUsd(pricing.pricePerGeneration)}`
        : '';

    const variants = {
      textToImage: fam.t2i?.model,
      imageToImage: fam.i2i?.model,
    };

    entries.push({
      id: formatModelRef(ProviderId.AtlasCloud, primary.model),
      provider: ProviderId.AtlasCloud,
      model: primary.model,
      label: `${fam.label}${priceHint}`,
      source: 'api' as const,
      kind: 'image',
      description: primary.profile ?? 'Atlas Cloud — billed to your wallet',
      atlas: pricing,
      imageVariants: variants,
    });
  }

  entries.sort((a, b) => {
    const pa = a.atlas?.pricePerGeneration ?? 999;
    const pb = b.atlas?.pricePerGeneration ?? 999;
    return pa - pb;
  });

  return entries;
}

export function atlasCatalogToModelEntries(
  models: AtlasCatalogModel[],
  kind: 'text' | 'image' | 'video',
): ModelEntry[] {
  const filtered = filterAtlasCatalogForKind(models, kind);

  if (kind !== 'image') {
    filtered.sort((a, b) => atlasSortPrice(a, kind) - atlasSortPrice(b, kind));
    return filtered.map((m) => {
      const pricing = parseAtlasPricing(m);
      const priceHint =
        kind === 'text' && pricing.inputPricePerM !== undefined
          ? ` · ${formatAtlasUsd(pricing.inputPricePerM)}/M in`
          : pricing.pricePerGeneration !== undefined
            ? ` · ${formatAtlasUsd(pricing.pricePerGeneration)}`
            : '';

      return {
        id: formatModelRef(ProviderId.AtlasCloud, m.model),
        provider: ProviderId.AtlasCloud,
        model: m.model,
        label: `${m.displayName}${priceHint}`,
        source: 'api' as const,
        kind,
        description: m.profile ?? 'Atlas Cloud — billed to your wallet',
        atlas: pricing,
      };
    });
  }

  const families = new Map<string, ImageFamilyAcc>();

  for (const m of filtered) {
    const key = imageModelFamilyKey(m.model);
    const variant = inferImageVariantFromCategories(m.categories, m.model);
    const label = imageModelFamilyLabel(m.displayName);
    const fam = families.get(key) ?? { label };
    if (variant === 'image-to-image') fam.i2i = pickPreferredVariant(fam.i2i, m);
    else fam.t2i = pickPreferredVariant(fam.t2i, m);
    if (!fam.label || fam.label.length < label.length) fam.label = label;
    families.set(key, fam);
  }

  return imageFamiliesToEntries(families);
}

export async function listAtlasCatalogModels(type: AtlasModelType): Promise<AtlasCatalogModel[]> {
  const cached = cache.get(type);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) {
    return cached.models;
  }

  const res = await fetch(`${ATLAS_MODELS_URL}?type=${type}`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Atlas Cloud models ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }

  const body = (await res.json()) as AtlasModelsResponse;
  const models = body.data ?? [];
  cache.set(type, { fetchedAt: Date.now(), models });
  return models;
}

export async function fetchAtlasModelEntries(
  kind: 'text' | 'image' | 'video',
): Promise<ModelEntry[]> {
  const type: AtlasModelType = kind === 'text' ? 'Text' : kind === 'image' ? 'Image' : 'Video';
  const catalog = await listAtlasCatalogModels(type);
  return atlasCatalogToModelEntries(catalog, kind);
}
