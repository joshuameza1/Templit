import {
  getPortsForNode,
  hubBindingsToParams,
  isImageReferencesPortForNode,
  nextWorkflowHubPortId,
  readWorkflowHubBindings,
  WORKFLOW_HUB_DROP_PORT,
  workflowInputsHubBindings,
  workflowOutputsHubBindings,
  type WorkflowDocument,
  type WorkflowHubBinding,
} from '@templit/schema';
import type { Connection, Edge } from '@xyflow/react';
import type { CanvasNode } from './convert';
import { docTypeOf, flowToDoc, toNodeInstance } from './convert';

function hubBindingHasEdges(
  hubType: string,
  portId: string,
  hubId: string,
  edges: { source: string; sourceHandle?: string | null; target: string; targetHandle?: string | null }[],
): boolean {
  if (hubType === 'workflow-inputs') {
    return edges.some((e) => e.source === hubId && e.sourceHandle === portId);
  }
  return edges.some((e) => e.target === hubId && e.targetHandle === portId);
}

export function syncWorkflowHubParams(
  nodes: CanvasNode[],
  edges: { source: string; sourceHandle?: string | null; target: string; targetHandle?: string | null }[],
): CanvasNode[] {
  const doc = flowToDoc(
    nodes,
    edges.map((e) => ({
      id: '',
      source: e.source,
      sourceHandle: e.sourceHandle ?? '',
      target: e.target,
      targetHandle: e.targetHandle ?? '',
    })),
  );

  return nodes.map((node) => {
    const type = docTypeOf(node);
    if (type !== 'workflow-inputs' && type !== 'workflow-outputs') return node;

    const instance = toNodeInstance(node);
    const bindings =
      type === 'workflow-inputs'
        ? workflowInputsHubBindings(instance, doc)
        : workflowOutputsHubBindings(instance, doc);

    const finalBindings = bindings.filter((b) =>
      hubBindingHasEdges(type, b.portId, node.id, edges),
    );

    return {
      ...node,
      data: {
        ...node.data,
        params: {
          ...node.data.params,
          ...hubBindingsToParams(finalBindings),
        },
      },
    };
  });
}

export interface HubConnectPatch {
  nodes: CanvasNode[];
  conn: Connection;
}

/** Normalize hub wiring direction and allocate binding slots on connect. */
export function patchHubConnection(
  nodes: CanvasNode[],
  conn: Connection,
  edges: readonly Pick<Edge, 'source' | 'sourceHandle' | 'target' | 'targetHandle'>[] = [],
): HubConnectPatch {
  const sourceNode = nodes.find((n) => n.id === conn.source);
  const targetNode = nodes.find((n) => n.id === conn.target);
  if (!sourceNode || !targetNode) return { nodes, conn };

  let nextNodes = nodes;
  let working: Connection = { ...conn };

  const sourceType = docTypeOf(sourceNode);
  const targetType = docTypeOf(targetNode);

  // Graph port dragged onto the inputs hub (graph → hub) → hub → graph.
  if (targetType === 'workflow-inputs') {
    const graphInput = getPortsForNode(toNodeInstance(sourceNode)).inputs.find(
      (p) => p.id === (conn.sourceHandle ?? ''),
    );
    if (!graphInput) return { nodes, conn };
    working = {
      source: targetNode.id,
      sourceHandle: conn.targetHandle ?? WORKFLOW_HUB_DROP_PORT,
      target: sourceNode.id,
      targetHandle: conn.sourceHandle ?? '',
    };
  }

  const hubAsSource = nextNodes.find((n) => n.id === working.source);
  const hubAsTarget = nextNodes.find((n) => n.id === working.target);
  if (!hubAsSource || !hubAsTarget) return { nodes: nextNodes, conn: working };

  const hubSourceType = docTypeOf(hubAsSource);
  const hubTargetType = docTypeOf(hubAsTarget);

  if (hubSourceType === 'workflow-inputs') {
    let sourceHandle = working.sourceHandle ?? WORKFLOW_HUB_DROP_PORT;
    const bindings = readWorkflowHubBindings(hubAsSource.data.params);
    const peerInput = getPortsForNode(toNodeInstance(hubAsTarget)).inputs.find(
      (p) => p.id === (working.targetHandle ?? ''),
    );
    const imageInputCount = Math.max(0, Number(hubAsTarget.data.params.imageInputs) || 0);
    const targetIsImageRefs = isImageReferencesPortForNode(
      docTypeOf(hubAsTarget),
      working.targetHandle ?? '',
      imageInputCount,
    );
    const bindingAlreadyTargets = (portId: string) =>
      edges.some(
        (e) =>
          e.source === hubAsSource.id &&
          e.sourceHandle === portId &&
          e.target === working.target &&
          e.targetHandle === working.targetHandle,
      );

    if (
      targetIsImageRefs &&
      sourceHandle !== WORKFLOW_HUB_DROP_PORT &&
      bindingAlreadyTargets(sourceHandle)
    ) {
      sourceHandle = WORKFLOW_HUB_DROP_PORT;
    }

    if (sourceHandle === WORKFLOW_HUB_DROP_PORT || !bindings.some((b) => b.portId === sourceHandle)) {
      const portId = nextWorkflowHubPortId(bindings);
      const created: WorkflowHubBinding = {
        portId,
        name: '',
        type: peerInput?.type ?? 'string',
        required: true,
      };
      nextNodes = nextNodes.map((n) =>
        n.id === hubAsSource.id
          ? {
              ...n,
              data: {
                ...n.data,
                params: { ...n.data.params, ...hubBindingsToParams([...bindings, created]) },
              },
            }
          : n,
      );
      sourceHandle = portId;
    }

    working = { ...working, sourceHandle };
  }

  if (hubTargetType === 'workflow-outputs') {
    let targetHandle = working.targetHandle ?? WORKFLOW_HUB_DROP_PORT;
    const bindings = readWorkflowHubBindings(hubAsTarget.data.params);
    const peerOutput = getPortsForNode(toNodeInstance(hubAsSource)).outputs.find(
      (p) => p.id === (working.sourceHandle ?? ''),
    );

    if (targetHandle === WORKFLOW_HUB_DROP_PORT || !bindings.some((b) => b.portId === targetHandle)) {
      const portId = nextWorkflowHubPortId(bindings);
      const created: WorkflowHubBinding = {
        portId,
        name: '',
        type: peerOutput?.type ?? 'string',
        required: true,
      };
      nextNodes = nextNodes.map((n) =>
        n.id === hubAsTarget.id
          ? {
              ...n,
              data: {
                ...n.data,
                params: { ...n.data.params, ...hubBindingsToParams([...bindings, created]) },
              },
            }
          : n,
      );
      targetHandle = portId;
    }

    working = { ...working, targetHandle };
  }

  return { nodes: nextNodes, conn: working };
}

export function ensureDefaultWorkflowHubs(doc: WorkflowDocument): WorkflowDocument {
  const hasInputs = doc.nodes.some((n) => n.type === 'workflow-inputs');
  const hasOutputs = doc.nodes.some((n) => n.type === 'workflow-outputs');
  if (hasInputs && hasOutputs) return doc;

  const nodes = [...doc.nodes];
  if (!hasInputs) {
    nodes.push({
      id: 'workflow-inputs-hub',
      type: 'workflow-inputs',
      position: { x: -420, y: 80 },
      params: { bindings: [] },
    });
  }
  if (!hasOutputs) {
    nodes.push({
      id: 'workflow-outputs-hub',
      type: 'workflow-outputs',
      position: { x: 1200, y: 80 },
      params: { bindings: [] },
    });
  }
  return { ...doc, nodes };
}
