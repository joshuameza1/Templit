import {
  allocateNodeDisplayName,
  getNodeDisplayName,
  NODE_DISPLAY_NAME_PARAM,
  readStoredNodeDisplayName,
} from '@templit/schema';
import type { CanvasNode } from './convert';
import { docTypeOf, toNodeInstance } from './convert';

/** Persist a stable display name on nodes that don't have one yet (legacy workflows). */
export function pinMissingNodeDisplayNames(nodes: CanvasNode[]): CanvasNode[] {
  const instances = nodes.map((n) => toNodeInstance(n));
  let changed = false;

  const next = nodes.map((node) => {
    const instance = toNodeInstance(node);
    if (readStoredNodeDisplayName(instance)) return node;
    changed = true;
    return {
      ...node,
      data: {
        ...node.data,
        params: {
          ...node.data.params,
          [NODE_DISPLAY_NAME_PARAM]: getNodeDisplayName(instance, instances),
        },
      },
    };
  });

  return changed ? next : nodes;
}

export function paramsWithAllocatedDisplayName(
  params: Record<string, unknown>,
  type: string,
  allNodes: CanvasNode[],
): Record<string, unknown> {
  const instances = allNodes.map((n) => toNodeInstance(n));
  return {
    ...params,
    [NODE_DISPLAY_NAME_PARAM]: allocateNodeDisplayName(type, instances),
  };
}

export function assignDisplayNamesToClones(
  clones: CanvasNode[],
  existingNodes: CanvasNode[],
): CanvasNode[] {
  const baseInstances = existingNodes.map((n) => toNodeInstance(n));
  const allocated: CanvasNode[] = [];

  for (const clone of clones) {
    const type = docTypeOf(clone);
    const displayName = allocateNodeDisplayName(type, [
      ...baseInstances,
      ...allocated.map((n) => toNodeInstance(n)),
    ]);
    allocated.push({
      ...clone,
      data: {
        ...clone.data,
        params: {
          ...clone.data.params,
          [NODE_DISPLAY_NAME_PARAM]: displayName,
        },
      },
    });
  }

  return allocated;
}
