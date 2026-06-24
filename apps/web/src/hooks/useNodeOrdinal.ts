'use client';

import { useNodes } from '@xyflow/react';
import { docTypeOf } from '@/lib/flow/convert';

/** 1-based index among nodes of the same document type on the canvas. */
export function useNodeOrdinal(nodeId: string, docType: string): number {
  const nodes = useNodes();
  const sameType = nodes
    .filter((n) => docTypeOf(n) === docType)
    .sort((a, b) => a.id.localeCompare(b.id));
  const idx = sameType.findIndex((n) => n.id === nodeId);
  return idx >= 0 ? idx + 1 : 1;
}
