'use client';

import {
  GENERATIONS_PARAM,
  isPersistableNodeOutput,
  readActiveGenerationOutput,
  readGenerationIndex,
  readGenerations,
  sanitizeNodeOutput,
} from '@templit/schema';
import { useCanvasApi } from '@/components/canvas/context';

export function useNodeDisplayOutput(
  nodeId: string,
  params: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const { statuses } = useCanvasApi();
  const history = readActiveGenerationOutput(params);
  const status = statuses[nodeId];
  const items = readGenerations(params);

  if (status?.status === 'running' || status?.status === 'pending') {
    if (status.output && isPersistableNodeOutput(status.output as Record<string, unknown>)) {
      return sanitizeNodeOutput(status.output as Record<string, unknown>);
    }
    return history;
  }

  if (items.length > 0) {
    return history;
  }

  if (GENERATIONS_PARAM in params && Array.isArray(params[GENERATIONS_PARAM]) && items.length === 0) {
    return undefined;
  }

  if (status?.output && isPersistableNodeOutput(status.output as Record<string, unknown>)) {
    return sanitizeNodeOutput(status.output as Record<string, unknown>);
  }

  return undefined;
}

export function useNodeGenerations(nodeId: string, params: Record<string, unknown>) {
  const {
    appendGeneration,
    setGenerationIndex,
    deleteGeneration,
    clearGenerations,
  } = useCanvasApi();

  const items = readGenerations(params);
  const index = readGenerationIndex(params, items);
  const output = useNodeDisplayOutput(nodeId, params);

  return {
    output,
    items,
    index,
    count: items.length,
    position: items.length === 0 ? 0 : index + 1,
    canPrev: index > 0,
    canNext: index < items.length - 1,
    goPrev: () => setGenerationIndex(nodeId, index - 1),
    goNext: () => setGenerationIndex(nodeId, index + 1),
    deleteCurrent: () => {
      const current = items[index];
      if (current) deleteGeneration(nodeId, current.id);
    },
    clearAll: () => clearGenerations(nodeId, 'all'),
    clearExceptCurrent: () => clearGenerations(nodeId, 'exceptCurrent'),
    appendGeneration: (out: Record<string, unknown>) => appendGeneration(nodeId, out),
  };
}
