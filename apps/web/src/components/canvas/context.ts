'use client';

import { createContext, useContext, type MouseEvent as ReactMouseEvent } from 'react';
import type { HandleType } from '@xyflow/react';
import type { PortConnectHighlight } from '@/lib/flow/portHighlight';
import type { GenerationJobMeta, PortTypeId } from '@templit/schema';
import type { WirePathEnd } from '@/lib/flow/wireDetach';

export interface NodeRunState {
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
  output?: Record<string, unknown>;
  error?: string;
}

/** True while a node is actively executing (locked for edits / delete). */
export function isNodeRunLocked(status: NodeRunState['status'] | undefined): boolean {
  return status === 'running';
}

export interface CanvasApi {
  workspaceId: string | null;
  /** Workspace-level Atlas dry-run mode (no API calls). */
  atlasDryRunEnabled?: boolean;
  notify?: (message: string, kind?: 'info' | 'success' | 'error') => void;
  statuses: Record<string, NodeRunState>;
  isNodeLocked(nodeId: string): boolean;
  /** Merge a params patch into a node (canvas state is the draft source of truth). */
  updateParams(
    nodeId: string,
    patch: Record<string, unknown>,
    options?: { recordHistory?: boolean },
  ): void;
  /** Persist a successful run output into the node's generation history. */
  appendGeneration(
    nodeId: string,
    output: Record<string, unknown>,
    meta?: GenerationJobMeta,
  ): void;
  setGenerationIndex(nodeId: string, index: number): void;
  deleteGeneration(nodeId: string, generationId: string): void;
  clearGenerations(nodeId: string, mode: 'all' | 'exceptCurrent'): void;
  /** Run one or more nodes (DAG-ordered, hard-blocked on missing inputs). */
  runNodes(nodeIds: string[]): void;
  running: boolean;
  /** Smoothly pan the viewport to center on a node. */
  focusNode(nodeId: string): void;
  /** Highlight a wired reference (source node + edge into consumer). */
  setHighlightedReference(sourceNodeId: string | null, consumerNodeId?: string): void;
  /** True while the user is dragging a wire from a port. */
  connecting: boolean;
  isNodeFullyIncompatible(
    nodeId: string,
    nodeType: string | undefined,
    inputs: ReadonlyArray<{ id: string; type: PortTypeId }>,
    outputs: ReadonlyArray<{ id: string; type: PortTypeId }>,
  ): boolean;
  getAddInputHighlight(nodeId: string, nodeType: string): PortConnectHighlight;
  getPortHighlight(
    nodeId: string,
    handleId: string,
    side: 'in' | 'out',
    portType: PortTypeId,
  ): PortConnectHighlight;
  /** Live output from static graph resolution (no run required for pure nodes). */
  getLiveOutput(nodeId: string, portId: string): unknown;
  /** Bumps when node params or edges change — subscribe for upstream live previews. */
  liveGraphRevision: string;
  /** Live value on a connected input port (follows upstream edge). */
  getLiveInput(nodeId: string, portId: string): unknown;
  getRouterIncomingType(nodeId: string): PortTypeId | null;
  /** Drop outgoing edges whose source handle is no longer valid (e.g. shrunk split-array). */
  pruneNodeOutputEdges(nodeId: string, maxItemIndex: number): void;
  /** Remove a workflow hub binding and its wires. */
  removeWorkflowHubBinding(hubNodeId: string, portId: string): void;
  /** Wire a canvas node to a generator when @mentioned in its prompt. */
  connectPromptReference(consumerNodeId: string, sourceNodeId: string): void;
  /** Remove reference wire when an @mention is deleted from the prompt. */
  disconnectPromptReference(consumerNodeId: string, sourceNodeId: string): void;
  /** Register a contenteditable prompt editor to flush before run/save. */
  registerPromptFlusher(flush: () => void): () => void;
  /** Begin dragging a port at this path end off the wire (`start` = source/output, `end` = target/input). */
  startWireDetach(edgeId: string, pathEnd: WirePathEnd, event: ReactMouseEvent): void;
  /** Edge being reconnected (renders power-cord stub). */
  reconnectingEdgeId: string | null;
  /** Handle being dragged off during reconnect. */
  reconnectingHandle: HandleType | null;
}

export const CanvasContext = createContext<CanvasApi | null>(null);

export function useCanvasApi(): CanvasApi {
  const ctx = useContext(CanvasContext);
  if (!ctx) throw new Error('useCanvasApi must be used inside FlowCanvas');
  return ctx;
}
