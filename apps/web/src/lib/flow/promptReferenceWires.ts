import { addEdge, type Edge } from '@xyflow/react';
import {
  getPortsForNode,
  isMultiWireInputPort,
  maxImageReferencesForModel,
  NodeType,
  parsePortType,
  type PortTypeId,
} from '@templit/schema';
import { docTypeOf, edgeStyleFor, newNodeId, toNodeInstance, type CanvasNode } from './convert';
import { canAddCompatibleInput, nextExpandableInputPort } from './expandableInputs';

const REF_PORT_RE = /^(image|video|audio)_/;

export function isPromptReferenceTargetHandle(handle: string | null | undefined): boolean {
  return !!handle && REF_PORT_RE.test(handle);
}

export function primaryMediaOutputForNode(
  node: CanvasNode,
): { handleId: string; portType: PortTypeId } | null {
  const instance = toNodeInstance(node);
  const outputs = getPortsForNode(instance).outputs;

  const pick = (id: string) => {
    const port = outputs.find((p) => p.id === id);
    return port ? { handleId: id, portType: port.type } : null;
  };

  switch (instance.type) {
    case NodeType.MediaVideo:
    case NodeType.VideoGenerator:
      return pick('video') ?? pick('image');
    case NodeType.MediaAudio:
      return pick('audio');
    default:
      return pick('image');
  }
}

export interface ConnectPromptReferenceResult {
  nodes: CanvasNode[];
  edges: Edge[];
  connected: boolean;
}

/** Wire a canvas node into a generator's reference inputs (used by @mention picker). */
export function connectPromptReferenceWire(
  nodes: CanvasNode[],
  edges: Edge[],
  consumerNodeId: string,
  sourceNodeId: string,
): ConnectPromptReferenceResult {
  if (consumerNodeId === sourceNodeId) {
    return { nodes, edges, connected: false };
  }

  const consumerNode = nodes.find((n) => n.id === consumerNodeId);
  const sourceNode = nodes.find((n) => n.id === sourceNodeId);
  if (!consumerNode || !sourceNode) {
    return { nodes, edges, connected: false };
  }

  const consumerType = docTypeOf(consumerNode);
  if (consumerType !== NodeType.ImageGenerator && consumerType !== NodeType.VideoGenerator) {
    return { nodes, edges, connected: false };
  }

  const alreadyWired = edges.some(
    (e) =>
      e.source === sourceNodeId &&
      e.target === consumerNodeId &&
      isPromptReferenceTargetHandle(e.targetHandle),
  );
  if (alreadyWired) {
    return { nodes, edges, connected: false };
  }

  const sourceOut = primaryMediaOutputForNode(sourceNode);
  if (!sourceOut) {
    return { nodes, edges, connected: false };
  }

  const dragBase = parsePortType(sourceOut.portType).base;
  if (consumerType === NodeType.ImageGenerator && dragBase !== 'image') {
    return { nodes, edges, connected: false };
  }

  const targetInstance = toNodeInstance(consumerNode);
  if (!canAddCompatibleInput(consumerType, sourceOut.portType, 'source', targetInstance.params)) {
    return { nodes, edges, connected: false };
  }

  const next = nextExpandableInputPort(consumerType, targetInstance.params, sourceOut.portType);
  if (!next) {
    return { nodes, edges, connected: false };
  }

  let nextNodes = nodes;
  if (Object.keys(next.paramsPatch).length > 0) {
    nextNodes = nodes.map((n) =>
      n.id === consumerNodeId
        ? {
            ...n,
            data: {
              ...n.data,
              params: { ...n.data.params, ...next.paramsPatch },
            },
          }
        : n,
    );
  }

  const updatedConsumer = nextNodes.find((n) => n.id === consumerNodeId)!;
  const updatedInstance = toNodeInstance(updatedConsumer);
  const updatedParams = updatedInstance.params;
  const targetPort = getPortsForNode(updatedInstance).inputs.find((p) => p.id === next.portId);
  const multiConnect =
    targetPort &&
    isMultiWireInputPort(consumerType, next.portId, updatedParams, targetPort.type);

  if (multiConnect) {
    const wired = edges.filter(
      (e) => e.target === consumerNodeId && e.targetHandle === next.portId,
    ).length;
    const model =
      typeof updatedConsumer.data.params.model === 'string'
        ? updatedConsumer.data.params.model
        : '';
    const limit =
      consumerType === NodeType.VideoGenerator
        ? next.portId.startsWith('video_')
          ? 3
          : next.portId.startsWith('audio_')
            ? 3
            : 9
        : model
          ? maxImageReferencesForModel(model)
          : 14;
    if (wired >= limit) {
      return { nodes: nextNodes, edges, connected: false };
    }
  }

  const base = multiConnect
    ? edges
    : edges.filter((e) => !(e.target === consumerNodeId && e.targetHandle === next.portId));

  const nextEdges = addEdge(
    {
      source: sourceNodeId,
      sourceHandle: sourceOut.handleId,
      target: consumerNodeId,
      targetHandle: next.portId,
      id: newNodeId('edge'),
      style: edgeStyleFor(sourceNode, sourceOut.handleId),
    },
    base,
  );

  return { nodes: nextNodes, edges: nextEdges, connected: true };
}

/** Remove reference wire(s) from source → consumer when an @mention is deleted. */
export function disconnectPromptReferenceWire(
  edges: Edge[],
  consumerNodeId: string,
  sourceNodeId: string,
): Edge[] {
  return edges.filter(
    (e) =>
      !(
        e.source === sourceNodeId &&
        e.target === consumerNodeId &&
        isPromptReferenceTargetHandle(e.targetHandle)
      ),
  );
}
