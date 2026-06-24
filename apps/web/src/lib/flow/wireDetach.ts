import { XYHandle } from '@xyflow/system';
import type {
  Connection,
  Edge,
  FinalConnectionState,
  HandleType,
  ReactFlowState,
} from '@xyflow/react';

/** Which end of the edge path the hotspot sits on (path is always source → target). */
export type WirePathEnd = 'start' | 'end';

export interface WireDetachHandlers {
  onReconnect: (oldEdge: Edge, connection: Connection) => void;
  onReconnectStart: (event: React.MouseEvent, edge: Edge, handleType: HandleType) => void;
  onReconnectEnd: (
    event: MouseEvent | TouchEvent,
    edge: Edge,
    handleType: HandleType,
    connectionState: FinalConnectionState,
  ) => void;
}

type StoreApiLike = {
  getState: () => ReactFlowState;
};

/**
 * Handle React Flow uses for reconnect when grabbing this path end.
 * RF passes the opposite port (the one that stays connected); the free end follows the cursor.
 */
export function dragHandleForPathEnd(edge: Edge, pathEnd: WirePathEnd) {
  return pathEnd === 'start'
    ? { nodeId: edge.target, id: edge.targetHandle ?? null, type: 'target' as const }
    : { nodeId: edge.source, id: edge.sourceHandle ?? null, type: 'source' as const };
}

function findHandleDomNode(
  store: StoreApiLike,
  nodeId: string,
  handleId: string | null,
  type: HandleType,
): Element | null {
  if (!handleId) return null;
  const { domNode, lib, rfId } = store.getState();
  if (!domNode) return null;
  return domNode.querySelector(
    `.${lib}-flow__handle[data-id="${rfId}-${nodeId}-${handleId}-${type}"]`,
  );
}

/** Start dragging the port at `pathEnd` off the wire (same as dragging that port handle). */
export function beginWireDetach(
  store: StoreApiLike,
  edge: Edge,
  pathEnd: WirePathEnd,
  event: React.MouseEvent,
  handlers: WireDetachHandlers,
): void {
  if (event.button !== 0) return;

  event.preventDefault();
  event.stopPropagation();

  const fromHandle = dragHandleForPathEnd(edge, pathEnd);
  const handleDomNode =
    findHandleDomNode(store, fromHandle.nodeId, fromHandle.id, fromHandle.type) ??
    (event.currentTarget as Element);

  const handleType = fromHandle.type;
  const {
    autoPanOnConnect,
    domNode,
    connectionMode,
    connectionRadius,
    lib,
    cancelConnection,
    nodeLookup,
    rfId: flowId,
    panBy,
    updateConnection,
    connectionDragThreshold,
  } = store.getState();

  const _onReconnectEnd = (evt: MouseEvent | TouchEvent, connectionState: FinalConnectionState) => {
    handlers.onReconnectEnd(evt, edge, handleType, connectionState);
  };

  XYHandle.onPointerDown(event.nativeEvent, {
    autoPanOnConnect,
    connectionMode,
    connectionRadius,
    domNode,
    handleId: fromHandle.id,
    nodeId: fromHandle.nodeId,
    nodeLookup,
    isTarget: fromHandle.type === 'target',
    edgeUpdaterType: fromHandle.type,
    lib,
    flowId,
    cancelConnection,
    panBy,
    isValidConnection: (...args) => store.getState().isValidConnection?.(...args) ?? true,
    onConnect: (conn) => handlers.onReconnect(edge, conn),
    onConnectStart: (_evt, params) => {
      store.getState().onConnectStart?.(_evt, params);
      handlers.onReconnectStart(event, edge, handleType);
    },
    onConnectEnd: (...args) => store.getState().onConnectEnd?.(...args),
    onReconnectEnd: _onReconnectEnd,
    updateConnection,
    getTransform: () => store.getState().transform,
    getFromHandle: () => store.getState().connection.fromHandle,
    dragThreshold: connectionDragThreshold,
    handleDomNode,
  });
}

/** Default grab point distance from each port along the stroke (flow px). */
export const WIRE_DETACH_OFFSET_PX = 28;

/** Hotspot on the stroke a fixed distance from a path end. */
export function pointOnPathFromEnd(
  path: string,
  pathEnd: WirePathEnd,
  offsetPx: number,
): { x: number; y: number } | null {
  if (typeof document === 'undefined' || !path) return null;
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', path);
  const length = el.getTotalLength();
  if (length <= 0) return null;

  const maxFromEnd = Math.max(0, (length - 4) / 2);
  const distance = Math.min(Math.max(0, offsetPx), maxFromEnd);
  const atLength = pathEnd === 'start' ? distance : length - distance;
  const p = el.getPointAtLength(atLength);
  return { x: p.x, y: p.y };
}
