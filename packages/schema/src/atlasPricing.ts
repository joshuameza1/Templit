export interface AtlasModelPricing {
  pricePerGeneration?: number;
  inputPricePerM?: number;
  outputPricePerM?: number;
  categories?: string[];
}

export interface AtlasCostEstimate {
  amount: number;
  label: string;
  detail?: string;
}

export interface AtlasCostSettings {
  width?: number;
  height?: number;
  length?: number;
  maxTokens?: number;
  promptChars?: number;
}

export function formatAtlasUsd(amount: number): string {
  if (amount >= 1) return `$${amount.toFixed(2)}`;
  if (amount >= 0.01) return `$${amount.toFixed(2)}`;
  if (amount >= 0.001) return `$${amount.toFixed(3)}`;
  return `$${amount.toFixed(4)}`;
}

export function estimateAtlasCost(
  pricing: AtlasModelPricing,
  kind: 'text' | 'image' | 'video',
  settings: AtlasCostSettings = {},
): AtlasCostEstimate | null {
  if (kind === 'image' && pricing.pricePerGeneration !== undefined) {
    const base = pricing.pricePerGeneration;
    const pixels = Math.max(1, (settings.width ?? 1024) * (settings.height ?? 1024));
    const refPixels = 1024 * 1024;
    const scale = Math.max(0.5, Math.min(2, pixels / refPixels));
    const amount = base * scale;
    const detail =
      scale !== 1
        ? `Base ${formatAtlasUsd(base)} · scaled for ${settings.width ?? 1024}×${settings.height ?? 1024}`
        : undefined;
    return { amount, label: `${formatAtlasUsd(amount)} est. per image`, detail };
  }

  if (kind === 'video' && pricing.pricePerGeneration !== undefined) {
    const base = pricing.pricePerGeneration;
    const frames = Math.max(1, settings.length ?? 81);
    const refFrames = 81;
    const scale = Math.max(0.25, frames / refFrames);
    const amount = base * scale;
    return {
      amount,
      label: `${formatAtlasUsd(amount)} est. per video`,
      detail: `Base ${formatAtlasUsd(base)} · ~${frames} frames`,
    };
  }

  if (kind === 'text' && pricing.inputPricePerM !== undefined && pricing.outputPricePerM !== undefined) {
    const inputTokens = Math.max(1, Math.ceil((settings.promptChars ?? 400) / 4));
    const outputTokens = Math.max(64, settings.maxTokens ?? 512);
    const amount =
      (inputTokens * pricing.inputPricePerM + outputTokens * pricing.outputPricePerM) / 1_000_000;
    return {
      amount,
      label: `${formatAtlasUsd(amount)} est. per run`,
      detail: `~${inputTokens} in + ~${outputTokens} out tokens`,
    };
  }

  if (pricing.pricePerGeneration !== undefined) {
    const amount = pricing.pricePerGeneration;
    return { amount, label: `${formatAtlasUsd(amount)} per generation` };
  }

  return null;
}
