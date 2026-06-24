import type { Edge } from '@xyflow/react';
import {
  type CanvasNode,
  docTypeOf,
  edgeStyleFor,
  newNodeId,
  templitFlowNodeShell,
} from './convert';

/** Clear edge selection so delete only removes edges tied to the new selection. */
export function deselectAllEdges(edges: Edge[]): Edge[] {
  return edges.map((e) => (e.selected ? { ...e, selected: false } : e));
}

export const DUPLICATE_OFFSET = { x: 48, y: 48 };

export interface DuplicateResult {
  nodes: CanvasNode[];
  edges: Edge[];
  idMap: Map<string, string>;
}

/** Nodes to duplicate — selected group if dragged node is in it, else the dragged/single selection. */
export function getDuplicateSources(nodes: CanvasNode[], dragged?: CanvasNode): CanvasNode[] {
  const selected = nodes.filter((n) => n.selected);
  if (dragged && selected.length > 0 && selected.some((n) => n.id === dragged.id)) {
    return selected;
  }
  if (dragged) return [dragged];
  return selected;
}

function cloneEdge(
  e: Edge,
  sourceId: string,
  targetId: string,
  styleSource: CanvasNode,
): Edge {
  return {
    ...e,
    id: newNodeId('edge'),
    selected: false,
    source: sourceId,
    target: targetId,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
    style: edgeStyleFor(styleSource, e.sourceHandle ?? ''),
  };
}

/**
 * Duplicate a node selection and wire the copies:
 *
 * - **Inside the selection** → copy the wire between the matching clones
 * - **Into the selection** (upstream node stays, target was duplicated) → same upstream
 *   also feeds the clone (outputs can fan out)
 * - **Out of the selection** (source was duplicated, downstream stays) → do not copy;
 *   originals keep downstream wires; clone outputs stay free (inputs are one-to-one)
 */
export function duplicateNodes(
  sources: CanvasNode[],
  allNodes: CanvasNode[],
  allEdges: Edge[],
  offset: { x: number; y: number },
): DuplicateResult {
  if (sources.length === 0) {
    return { nodes: [], edges: [], idMap: new Map() };
  }

  const sourceIds = new Set(sources.map((n) => n.id));
  const idMap = new Map<string, string>();
  const nodeById = new Map(allNodes.map((n) => [n.id, n]));

  const nodes: CanvasNode[] = sources.map((n) => {
    const newId = newNodeId(docTypeOf(n));
    idMap.set(n.id, newId);
    return {
      ...n,
      id: newId,
      position: {
        x: n.position.x + offset.x,
        y: n.position.y + offset.y,
      },
      selected: true,
      data: { params: structuredClone(n.data.params ?? {}) },
    };
  });

  const cloneByOldId = new Map(
    sources.map((n) => [n.id, nodes.find((dup) => dup.id === idMap.get(n.id))!]),
  );

  const edges: Edge[] = [];

  for (const e of allEdges) {
    const inSource = sourceIds.has(e.source);
    const inTarget = sourceIds.has(e.target);

    if (inSource && inTarget) {
      const newSource = idMap.get(e.source)!;
      const newTarget = idMap.get(e.target)!;
      edges.push(cloneEdge(e, newSource, newTarget, cloneByOldId.get(e.source)!));
      continue;
    }

    if (!inSource && inTarget) {
      const upstream = nodeById.get(e.source);
      const newTarget = idMap.get(e.target)!;
      if (!upstream) continue;
      edges.push(cloneEdge(e, e.source, newTarget, upstream));
    }

    // inSource && !inTarget → downstream wire stays on the original only
  }

  return { nodes, edges, idMap };
}

export interface ClipboardPayload {
  nodes: Array<{
    rfType: string;
    relativePosition: { x: number; y: number };
    params: Record<string, unknown>;
  }>;
  edges: Array<{
    sourceIndex: number;
    sourceHandle: string;
    targetIndex: number;
    targetHandle: string;
  }>;
}

export function buildClipboard(sources: CanvasNode[], allEdges: Edge[]): ClipboardPayload | null {
  if (sources.length === 0) return null;

  const sourceIds = new Set(sources.map((n) => n.id));
  const indexById = new Map(sources.map((n, i) => [n.id, i]));
  const minX = Math.min(...sources.map((n) => n.position.x));
  const minY = Math.min(...sources.map((n) => n.position.y));

  const nodes = sources.map((n) => ({
    rfType: n.type ?? 'templitText',
    relativePosition: {
      x: n.position.x - minX,
      y: n.position.y - minY,
    },
    params: structuredClone(n.data.params ?? {}),
  }));

  const edges = allEdges
    .filter((e) => sourceIds.has(e.source) && sourceIds.has(e.target))
    .map((e) => ({
      sourceIndex: indexById.get(e.source)!,
      sourceHandle: e.sourceHandle ?? '',
      targetIndex: indexById.get(e.target)!,
      targetHandle: e.targetHandle ?? '',
    }));

  return { nodes, edges };
}

export function pasteClipboard(
  payload: ClipboardPayload,
  anchor: { x: number; y: number },
): DuplicateResult {
  const idMap = new Map<string, string>();
  const tempIds = payload.nodes.map(() => newNodeId('clip'));

  const nodes: CanvasNode[] = payload.nodes.map((n, i) => {
    const id = tempIds[i]!;
    idMap.set(String(i), id);
    return {
      id,
      type: n.rfType,
      position: {
        x: anchor.x + n.relativePosition.x,
        y: anchor.y + n.relativePosition.y,
      },
      selected: true,
      data: { params: structuredClone(n.params) },
      ...templitFlowNodeShell(),
    };
  });

  const edges: Edge[] = payload.edges.map((e) => {
    const sourceNode = nodes[e.sourceIndex]!;
    return {
      id: newNodeId('edge'),
      source: nodes[e.sourceIndex]!.id,
      sourceHandle: e.sourceHandle,
      target: nodes[e.targetIndex]!.id,
      targetHandle: e.targetHandle,
      style: edgeStyleFor(sourceNode, e.sourceHandle),
    };
  });

  return { nodes, edges, idMap };
}

/** Top-left of the selection bounding box. */
export function selectionAnchor(nodes: CanvasNode[]): { x: number; y: number } {
  if (nodes.length === 0) return { x: 0, y: 0 };
  return {
    x: Math.min(...nodes.map((n) => n.position.x)),
    y: Math.min(...nodes.map((n) => n.position.y)),
  };
}
