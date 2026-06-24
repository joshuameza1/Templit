import {
  parsePortType,
  portTypeLabel,
  type PortTypeId,
  type WorkflowInterface,
  type WorkflowPort,
} from '@templit/schema';
import { readAssetUrl } from '@templit/engine';

export interface ResolvedNestedOutput {
  portId: string;
  label: string;
  type: PortTypeId;
  value: unknown;
}

const HERO_BASE_PRIORITY = ['image', 'video', 'audio', 'string', 'integer', 'boolean'] as const;

export function readWorkflowInterface(params: Record<string, unknown>): WorkflowInterface {
  const iface = params.interface as WorkflowInterface | undefined;
  if (iface && Array.isArray(iface.outputs)) {
    return {
      inputs: Array.isArray(iface.inputs) ? iface.inputs : [],
      outputs: iface.outputs,
    };
  }
  return { inputs: [], outputs: [] };
}

/** Join published output ports with a node's stored run output. */
export function resolveNestedOutputs(
  ifaceOutputs: readonly WorkflowPort[],
  output: Record<string, unknown> | undefined,
): ResolvedNestedOutput[] {
  if (!output) return [];
  const rows: ResolvedNestedOutput[] = [];
  for (const port of ifaceOutputs) {
    const value = output[port.name];
    if (value === undefined || value === null) continue;
    rows.push({
      portId: port.name,
      label: port.name,
      type: port.type,
      value,
    });
  }
  return rows;
}

/** Pick the output that should fill the hero preview area. */
export function pickHeroOutput(outputs: readonly ResolvedNestedOutput[]): ResolvedNestedOutput | null {
  if (outputs.length === 0) return null;
  if (outputs.length === 1) return outputs[0];
  for (const base of HERO_BASE_PRIORITY) {
    const hit = outputs.find((o) => parsePortType(o.type).base === base);
    if (hit) return hit;
  }
  return outputs[0] ?? null;
}

/** Non-hero outputs shown as line items when multiple ports have values. */
export function listLineItemOutputs(
  outputs: readonly ResolvedNestedOutput[],
  hero: ResolvedNestedOutput | null,
): ResolvedNestedOutput[] {
  if (outputs.length <= 1) return [];
  if (!hero) return [...outputs];
  return outputs.filter((o) => o.portId !== hero.portId);
}

export function assetUrlsFromValue(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) {
    const urls: string[] = [];
    for (const item of value) {
      const url = readAssetUrl(item);
      if (url) urls.push(url);
    }
    return urls;
  }
  const url = readAssetUrl(value);
  return url ? [url] : [];
}

export function firstAssetUrlFromOutput(output: Record<string, unknown> | undefined): string | null {
  if (!output) return null;
  for (const value of Object.values(output)) {
    const urls = assetUrlsFromValue(value);
    if (urls[0]) return urls[0];
  }
  return null;
}

export function allAssetUrlsFromOutput(output: Record<string, unknown> | undefined): string[] {
  if (!output) return [];
  const urls: string[] = [];
  for (const value of Object.values(output)) {
    urls.push(...assetUrlsFromValue(value));
  }
  return urls;
}

export function nestedOutputTypeLabel(type: PortTypeId): string {
  return portTypeLabel(type);
}

export function nestedOutputPreviewText(value: unknown, type: PortTypeId): string {
  const { isArray } = parsePortType(type);
  if (isArray && Array.isArray(value)) {
    if (value.length === 0) return 'Empty';
    const base = parsePortType(type).base;
    if (base === 'image' || base === 'video' || base === 'audio') {
      return `${value.length} item${value.length === 1 ? '' : 's'}`;
    }
    return value
      .slice(0, 3)
      .map((item) => nestedOutputScalarText(item))
      .filter(Boolean)
      .join(', ')
      .concat(value.length > 3 ? '…' : '');
  }
  return nestedOutputScalarText(value);
}

function nestedOutputScalarText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const url = readAssetUrl(value);
  if (url) return url.split('/').pop() ?? 'Asset';
  if (Array.isArray(value)) return `${value.length} items`;
  try {
    const json = JSON.stringify(value);
    return json.length > 80 ? `${json.slice(0, 77)}…` : json;
  } catch {
    return String(value);
  }
}
