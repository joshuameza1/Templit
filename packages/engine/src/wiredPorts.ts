import type { PortValue } from './run';

export interface InputEdgeRef {
  source: string;
  sourcePort: string;
  sourceLabel: string;
}

/** Expand a port value into individual items (scalar → one item, array → many). */
export function valuesForPort(value: PortValue | undefined): (PortValue | undefined)[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value as (PortValue | undefined)[];
  return [value];
}

/**
 * Flatten multi-wire aggregate port values in connection order.
 * Each wire may contribute a scalar or an array; all items are merged into one list.
 */
export function flattenWiredPortValues<T extends PortValue>(
  portValue: PortValue | undefined,
  edges: InputEdgeRef[],
): T[] {
  if (edges.length === 0) return [];

  if (edges.length === 1) {
    return valuesForPort(portValue).filter((v) => v !== undefined) as T[];
  }

  const edgeValues = Array.isArray(portValue) ? portValue : edges.map(() => portValue);
  const out: T[] = [];
  for (let i = 0; i < edges.length; i++) {
    for (const value of valuesForPort(edgeValues[i])) {
      if (value !== undefined) out.push(value as T);
    }
  }
  return out;
}
