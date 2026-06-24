import { formatModelRef, ProviderId, type ModelEntry } from './models';
import { curatedAtlasVideoFamilies } from './atlasRouting';
import { videoModelFamilyKey } from './videoModelFamilies';

function variantPath(
  api: ModelEntry[],
  familyKey: string,
  suffix: 'text-to-video' | 'image-to-video' | 'reference-to-video',
): string | undefined {
  const hit = api.find(
    (m) =>
      videoModelFamilyKey(m.model) === familyKey &&
      m.model.toLowerCase().endsWith(`/${suffix}`),
  );
  return hit?.model;
}

/** Keep only curated API video families (from atlas-routing.json), with variant metadata. */
export function filterCuratedVideoGeneratorApiModels(models: ModelEntry[]): ModelEntry[] {
  const api = models.filter((m) => m.source === 'api' && m.kind === 'video');
  const out: ModelEntry[] = [];

  for (const spec of curatedAtlasVideoFamilies()) {
    const textToVideo = variantPath(api, spec.familyKey, 'text-to-video');
    const imageToVideo = variantPath(api, spec.familyKey, 'image-to-video');
    const referenceToVideo = variantPath(api, spec.familyKey, 'reference-to-video');

    const primary = textToVideo ?? imageToVideo ?? referenceToVideo;
    if (!primary) continue;

    const catalogHit = api.find((m) => m.model === primary) ?? api.find(
      (m) => videoModelFamilyKey(m.model) === spec.familyKey,
    );
    if (!catalogHit) continue;

    out.push({
      ...catalogHit,
      id: formatModelRef(ProviderId.AtlasCloud, primary),
      model: primary,
      label: spec.label,
      videoVariants: {
        textToVideo,
        imageToVideo,
        referenceToVideo,
      },
    });
  }

  return out;
}

export function defaultVideoGeneratorApiModelRef(models: ModelEntry[]): string {
  const curated = filterCuratedVideoGeneratorApiModels(models);
  if (curated[0]) return curated[0].id;
  return formatModelRef(ProviderId.AtlasCloud, 'bytedance/seedance-2.0/text-to-video');
}
