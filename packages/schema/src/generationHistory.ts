import type { GenerationJobMeta } from './generationMeta';
import { GENERATION_EXECUTION_META_KEY } from './generationMeta';

export interface NodeGeneration {
  id: string;
  savedAt: string;
  output: Record<string, unknown>;
  /** Job + settings snapshot captured when this entry was saved. */
  meta?: GenerationJobMeta;
}

export const GENERATIONS_PARAM = 'generations';
export const GENERATION_INDEX_PARAM = 'generationIndex';

function isGeneration(value: unknown): value is NodeGeneration {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as NodeGeneration).id === 'string' &&
    typeof (value as NodeGeneration).savedAt === 'string' &&
    typeof (value as NodeGeneration).output === 'object' &&
    (value as NodeGeneration).output !== null
  );
}

export function sanitizeNodeOutput(output: Record<string, unknown>): Record<string, unknown> {
  const { _progress, [GENERATION_EXECUTION_META_KEY]: _execution, ...rest } = output;
  return rest;
}

/** True when output has persistable node results (not progress-only). */
export function isPersistableNodeOutput(output: Record<string, unknown> | null | undefined): boolean {
  if (!output) return false;
  const clean = sanitizeNodeOutput(output);
  return Object.keys(clean).length > 0;
}

export function readGenerations(params: Record<string, unknown>): NodeGeneration[] {
  const raw = params[GENERATIONS_PARAM];
  if (!Array.isArray(raw)) return [];
  return raw.filter(isGeneration);
}

export function readGenerationIndex(params: Record<string, unknown>, items: NodeGeneration[]): number {
  const raw = params[GENERATION_INDEX_PARAM];
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(items.length - 1, Math.trunc(raw)));
  }
  return Math.max(0, items.length - 1);
}

export function readActiveGenerationOutput(
  params: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const items = readGenerations(params);
  if (items.length === 0) return undefined;
  const index = readGenerationIndex(params, items);
  return items[index]?.output;
}

export function newGenerationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function appendGenerationToParams(
  params: Record<string, unknown>,
  output: Record<string, unknown>,
  meta?: GenerationJobMeta,
): Pick<Record<string, unknown>, typeof GENERATIONS_PARAM | typeof GENERATION_INDEX_PARAM> {
  const items = readGenerations(params);
  const clean = sanitizeNodeOutput(output);
  const last = items[items.length - 1];
  if (last && JSON.stringify(last.output) === JSON.stringify(clean)) {
    return {
      [GENERATIONS_PARAM]: items,
      [GENERATION_INDEX_PARAM]: items.length - 1,
    };
  }
  const entry: NodeGeneration = {
    id: newGenerationId(),
    savedAt: new Date().toISOString(),
    output: clean,
    ...(meta ? { meta } : {}),
  };
  const next = [...items, entry];
  return {
    [GENERATIONS_PARAM]: next,
    [GENERATION_INDEX_PARAM]: next.length - 1,
  };
}

export function setGenerationIndexInParams(
  params: Record<string, unknown>,
  index: number,
): Pick<Record<string, unknown>, typeof GENERATION_INDEX_PARAM> {
  const items = readGenerations(params);
  return {
    [GENERATION_INDEX_PARAM]: Math.max(0, Math.min(items.length - 1, index)),
  };
}

export function deleteGenerationFromParams(
  params: Record<string, unknown>,
  generationId: string,
): Pick<Record<string, unknown>, typeof GENERATIONS_PARAM | typeof GENERATION_INDEX_PARAM> {
  const items = readGenerations(params);
  const index = readGenerationIndex(params, items);
  const next = items.filter((g) => g.id !== generationId);
  if (next.length === 0) {
    return { [GENERATIONS_PARAM]: [], [GENERATION_INDEX_PARAM]: 0 };
  }
  const removedIndex = items.findIndex((g) => g.id === generationId);
  let nextIndex = index;
  if (removedIndex >= 0 && removedIndex < index) nextIndex = index - 1;
  if (removedIndex === index) nextIndex = Math.min(index, next.length - 1);
  return {
    [GENERATIONS_PARAM]: next,
    [GENERATION_INDEX_PARAM]: Math.max(0, nextIndex),
  };
}

export function clearGenerationsInParams(
  params: Record<string, unknown>,
  mode: 'all' | 'exceptCurrent',
): Pick<Record<string, unknown>, typeof GENERATIONS_PARAM | typeof GENERATION_INDEX_PARAM> {
  const items = readGenerations(params);
  if (items.length === 0) {
    return { [GENERATIONS_PARAM]: [], [GENERATION_INDEX_PARAM]: 0 };
  }
  if (mode === 'all') {
    return { [GENERATIONS_PARAM]: [], [GENERATION_INDEX_PARAM]: 0 };
  }
  const index = readGenerationIndex(params, items);
  const current = items[index];
  if (!current) {
    return { [GENERATIONS_PARAM]: [], [GENERATION_INDEX_PARAM]: 0 };
  }
  return {
    [GENERATIONS_PARAM]: [current],
    [GENERATION_INDEX_PARAM]: 0,
  };
}
