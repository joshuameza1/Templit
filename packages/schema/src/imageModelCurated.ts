import { formatModelRef, ProviderId, type ModelEntry } from './models';
import { curatedAtlasImageFamilies } from './atlasRouting';
import { imageModelFamilyKey } from './imageModelFamilies';

export function familyKeyFromModelEntry(entry: ModelEntry): string {
  const path =
    entry.imageVariants?.textToImage ??
    entry.imageVariants?.imageToImage ??
    entry.model;
  return imageModelFamilyKey(path);
}

/** Keep only curated API image families (from atlas-routing.json), in display order. */
export function filterCuratedImageGeneratorApiModels(models: ModelEntry[]): ModelEntry[] {
  const api = models.filter((m) => m.source === 'api' && m.kind === 'image');
  const out: ModelEntry[] = [];

  for (const spec of curatedAtlasImageFamilies()) {
    const hit = api.find((m) => familyKeyFromModelEntry(m) === spec.familyKey);
    if (!hit) continue;
    out.push({
      ...hit,
      label: spec.label,
    });
  }

  return out;
}

export function defaultImageGeneratorApiModelRef(models: ModelEntry[]): string {
  const curated = filterCuratedImageGeneratorApiModels(models);
  if (curated[0]) return curated[0].id;
  return formatModelRef(ProviderId.AtlasCloud, 'google/nano-banana-2/text-to-image');
}
