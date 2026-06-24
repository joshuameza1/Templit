'use client';

import {
  estimateAtlasCost,
  ProviderId,
  type AtlasCostSettings,
  type ModelEntry,
} from '@templit/schema';

interface AtlasPriceEstimateProps {
  model: ModelEntry | undefined;
  kind: 'text' | 'image' | 'video';
  settings?: AtlasCostSettings;
}

export function AtlasPriceEstimate({ model, kind, settings }: AtlasPriceEstimateProps) {
  if (!model || model.provider !== ProviderId.AtlasCloud || !model.atlas) return null;

  const estimate = estimateAtlasCost(model.atlas, kind, settings);
  if (!estimate) return null;

  return (
    <p
      className="nodrag mb-2 text-[11px] text-emerald-400/90"
      title={estimate.detail ?? 'Estimate from Atlas Cloud catalog pricing'}
    >
      {estimate.label}
      {estimate.detail ? ` · ${estimate.detail}` : ''}
    </p>
  );
}
