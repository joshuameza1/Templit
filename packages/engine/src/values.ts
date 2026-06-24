import type { AssetValue, PortValue } from './run';

export function portValueToString(value: PortValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((v) => portValueToString(v)).join('');
  if (typeof value === 'object' && 'kind' in value && value.kind === 'asset') {
    return value.url;
  }
  return String(value);
}

/** Read an asset URL from a node output port value (ignores `_progress` metadata). */
export function readAssetUrl(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const asset = value as AssetValue;
  if (asset.kind !== 'asset' || typeof asset.url !== 'string' || !asset.url) return null;
  return asset.url;
}

/** Read ComfyUI-native file metadata from a port value (for chained local gens). */
export function readComfyImageRef(value: unknown): AssetValue['comfy'] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const asset = value as AssetValue;
  if (asset.kind !== 'asset' || typeof asset.comfy?.filename !== 'string') return undefined;
  return asset.comfy;
}

/** Read an asset URL from a node's stored output record. */
export function readAssetFromNodeOutput(
  output: Record<string, unknown> | null | undefined,
  portId: string,
): string | null {
  if (!output) return null;
  return readAssetUrl(output[portId]);
}

export function portValueToStringArray(value: PortValue | undefined): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.map((v) => portValueToString(v));
  return [portValueToString(value)];
}

/** Parse delimiter param — supports `\n`, `\t` escape sequences. */
export function parseDelimiter(raw: unknown): string {
  if (typeof raw !== 'string') return '\n';
  return raw.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
}
