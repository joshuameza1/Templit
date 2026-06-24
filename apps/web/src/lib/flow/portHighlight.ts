import { portTypesMatch, type PortTypeId } from '@templit/schema';
import { canAddCompatibleInput } from './expandableInputs';

export interface ConnectionDragState {
  nodeId: string;
  handleId: string;
  handleKind: 'source' | 'target';
  portType: PortTypeId;
}

export type PortConnectHighlight = 'none' | 'origin' | 'compatible' | 'incompatible';

export function getPortConnectHighlight(
  drag: ConnectionDragState | null,
  nodeId: string,
  handleId: string,
  handleKind: 'source' | 'target',
  portType: PortTypeId,
): PortConnectHighlight {
  if (!drag) return 'none';

  if (drag.nodeId === nodeId && drag.handleId === handleId) return 'origin';

  if (drag.handleKind === handleKind) return 'incompatible';

  if (!portTypesMatch(portType, drag.portType)) return 'incompatible';

  const conn =
    drag.handleKind === 'source'
      ? {
          source: drag.nodeId,
          sourceHandle: drag.handleId,
          target: nodeId,
          targetHandle: handleId,
        }
      : {
          source: nodeId,
          sourceHandle: handleId,
          target: drag.nodeId,
          targetHandle: drag.handleId,
        };

  if (conn.source === conn.target) return 'incompatible';

  return 'compatible';
}

export function isNodeFullyIncompatible(
  drag: ConnectionDragState | null,
  nodeId: string,
  inputs: ReadonlyArray<{ id: string; type: PortTypeId }>,
  outputs: ReadonlyArray<{ id: string; type: PortTypeId }>,
  nodeType?: string,
  params?: Record<string, unknown>,
): boolean {
  if (!drag) return false;

  const ports = [
    ...inputs.map((p) => ({ id: p.id, handleKind: 'target' as const, type: p.type })),
    ...outputs.map((p) => ({ id: p.id, handleKind: 'source' as const, type: p.type })),
  ];

  const canExpand =
    nodeType &&
    drag.nodeId !== nodeId &&
    canAddCompatibleInput(nodeType, drag.portType, drag.handleKind, params);

  if (ports.length === 0) {
    return !canExpand;
  }

  const allIncompatible = ports.every(
    (p) => getPortConnectHighlight(drag, nodeId, p.id, p.handleKind, p.type) === 'incompatible',
  );

  if (!allIncompatible) return false;

  return !canExpand;
}

export function getAddInputHighlight(
  drag: ConnectionDragState | null,
  nodeId: string,
  nodeType: string,
  params?: Record<string, unknown>,
): PortConnectHighlight {
  if (!drag || drag.nodeId === nodeId) return 'none';
  if (!canAddCompatibleInput(nodeType, drag.portType, drag.handleKind, params)) return 'incompatible';
  return 'compatible';
}
