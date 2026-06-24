/**
 * Templit port type system — JS-style scalars plus arrays.
 * Matching is STRICT: two ports connect only when their types are identical.
 */

export const SCALAR_TYPES = ['string', 'integer', 'boolean', 'image', 'video', 'audio'] as const;

export type ScalarType = (typeof SCALAR_TYPES)[number];

/** `"string"`, `"image"`, … or array forms `"string[]"`, `"image[]"`, … */
export type PortTypeId = ScalarType | `${ScalarType}[]`;

export interface ParsedPortType {
  base: ScalarType;
  isArray: boolean;
}

export function parsePortType(id: PortTypeId): ParsedPortType {
  if (id.endsWith('[]')) {
    return { base: id.slice(0, -2) as ScalarType, isArray: true };
  }
  return { base: id as ScalarType, isArray: false };
}

export function isPortTypeId(value: string): value is PortTypeId {
  const base = value.endsWith('[]') ? value.slice(0, -2) : value;
  return (SCALAR_TYPES as readonly string[]).includes(base);
}

/** Strict matching: exact type equality, no coercion, no scalar→array wrapping. */
export function portTypesMatch(a: PortTypeId, b: PortTypeId): boolean {
  return a === b;
}

/** Canvas wire/handle colors for scalar ports. */
export const PORT_COLORS: Record<ScalarType, string> = {
  string: '#c084fc',
  integer: '#60a5fa',
  boolean: '#94a3b8',
  image: '#34d399',
  video: '#fb923c',
  audio: '#facc15',
};

/** Array ports — shifted hue so lists read distinctly from scalars (e.g. text vs text[]). */
export const PORT_ARRAY_COLORS: Record<ScalarType, string> = {
  string: '#38bdf8',
  integer: '#818cf8',
  boolean: '#a8b4c4',
  image: '#5eead4',
  video: '#fdba74',
  audio: '#fde047',
};

export function portColor(id: PortTypeId): string {
  const { base, isArray } = parsePortType(id);
  return isArray ? PORT_ARRAY_COLORS[base] : PORT_COLORS[base];
}

export function portIsArray(id: PortTypeId): boolean {
  return parsePortType(id).isArray;
}

const PORT_TYPE_LABELS: Record<ScalarType, string> = {
  string: 'Text',
  integer: 'Integer',
  boolean: 'Boolean',
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
};

/** Human label for a port type (e.g. `string[]` → "[Text]"). */
export function portTypeLabel(type: PortTypeId): string {
  const { base, isArray } = parsePortType(type);
  const name = PORT_TYPE_LABELS[base];
  return isArray ? `[${name}]` : name;
}

/** Neutral handle color before a router has learned its type. */
export const ROUTER_UNROUTED_COLOR = '#6b7280';

/** A declared input or output on a node. */
export interface PortSpec {
  id: string;
  label: string;
  type: PortTypeId;
  required?: boolean;
}
