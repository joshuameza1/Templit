import type { PortValue } from './run';
import { assetUrlFromPortValue, type InputEdgeRef } from './imageInputs';
import { flattenWiredPortValues, valuesForPort } from './wiredPorts';

function portIndex(portId: string, prefix: string): number {
  return Number(portId.slice(prefix.length + 1)) || 0;
}

function wiredUrlsForPrefix(
  prefix: string,
  inputs: Record<string, PortValue | undefined>,
  edgesByPort: Record<string, InputEdgeRef[]> | undefined,
): string[] {
  const portIds = Object.keys(inputs)
    .filter((id) => id.startsWith(`${prefix}_`))
    .sort((a, b) => portIndex(a, prefix) - portIndex(b, prefix));

  const urls: string[] = [];

  for (const portId of portIds) {
    const portEdges = edgesByPort?.[portId];
    const portValue = inputs[portId];

    if (portEdges?.length) {
      for (const value of flattenWiredPortValues<PortValue>(portValue, portEdges)) {
        const url = assetUrlFromPortValue(value);
        if (url) urls.push(url);
      }
      continue;
    }

    for (const item of valuesForPort(portValue)) {
      const url = assetUrlFromPortValue(item);
      if (url) urls.push(url);
    }
  }

  return urls;
}

export function collectWiredVideoMedia(
  inputs: Record<string, PortValue | undefined>,
  edgesByPort?: Record<string, InputEdgeRef[]>,
): { images: string[]; videos: string[]; audios: string[] } {
  return {
    images: wiredUrlsForPrefix('image', inputs, edgesByPort),
    videos: wiredUrlsForPrefix('video', inputs, edgesByPort),
    audios: wiredUrlsForPrefix('audio', inputs, edgesByPort),
  };
}
