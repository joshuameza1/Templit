import {
  getPortsForNode,
  getNodeDisplayName,
  isMultiWireInputPort,
  isWorkflowInputsHub,
  isWorkflowOutputsHub,
  NodeType,
  portTypesConnect,
  WORKFLOW_HUB_DROP_PORT,
  workflowInputsHubBindings,
  workflowOutputsHubBindings,
  type NodeInstance,
  type PortSpec,
  type WorkflowDocument,
} from '@templit/schema';
import { topologicalOrder, computeFullWorkflowRunSet } from './graph';
import { isOutputAlreadyAvailable, isUpstreamOutputAvailable, resolveStaticGraphOutputs } from './static';
import type { NodeOutputs, PortValue } from './run';

export interface EdgeIssue {
  edgeId: string;
  reason: string;
}

function effectiveImageInputCount(node: NodeInstance, doc: WorkflowDocument): number {
  let max = Math.max(0, Number(node.params.imageInputs) || 0);
  for (const edge of doc.edges) {
    if (edge.target !== node.id) continue;
    const match = /^image_(\d+)$/.exec(edge.targetPort);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}

function resolveOutputPort(
  doc: WorkflowDocument,
  node: NodeInstance,
  portId: string,
): PortSpec | undefined {
  if (isWorkflowInputsHub(node.type)) {
    const binding = workflowInputsHubBindings(node, doc).find((b) => b.portId === portId);
    if (binding) {
      return { id: binding.portId, label: binding.name.trim() || 'Input', type: binding.type };
    }
  }
  return getPortsForNode(node).outputs.find((p) => p.id === portId);
}

function resolveInputPort(
  doc: WorkflowDocument,
  node: NodeInstance,
  portId: string,
): PortSpec | undefined {
  if (isWorkflowOutputsHub(node.type)) {
    const binding = workflowOutputsHubBindings(node, doc).find((b) => b.portId === portId);
    if (binding) {
      return {
        id: binding.portId,
        label: binding.name.trim() || 'Output',
        type: binding.type,
        required: true,
      };
    }
  }

  const found = getPortsForNode(node).inputs.find((p) => p.id === portId);
  if (found) return found;

  const imageMatch = /^image_(\d+)$/.exec(portId);
  if (
    imageMatch &&
    (node.type === NodeType.ImageGenerator || node.type === NodeType.Assistant) &&
    doc.edges.some((e) => e.target === node.id && e.targetPort === portId)
  ) {
    const imageInputCount = effectiveImageInputCount(node, doc);
    const isRefs = imageInputCount === 1 && portId === 'image_1';
    return { id: portId, label: 'Image', type: isRefs ? 'image[]' : 'image' };
  }

  return undefined;
}

/**
 * Structural validation: edges must reference real nodes/ports, types must
 * match STRICTLY. Image Generator reference ports accept multiple image wires.
 */
export function validateEdges(doc: WorkflowDocument): EdgeIssue[] {
  const issues: EdgeIssue[] = [];
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const seenTargets = new Set<string>();

  for (const edge of doc.edges) {
    if (
      edge.sourcePort === WORKFLOW_HUB_DROP_PORT ||
      edge.targetPort === WORKFLOW_HUB_DROP_PORT
    ) {
      issues.push({ edgeId: edge.id, reason: 'Incomplete hub connection' });
      continue;
    }

    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source) {
      issues.push({ edgeId: edge.id, reason: `Source node "${edge.source}" does not exist` });
      continue;
    }
    if (!target) {
      issues.push({ edgeId: edge.id, reason: `Target node "${edge.target}" does not exist` });
      continue;
    }

    const sourcePort = resolveOutputPort(doc, source, edge.sourcePort);
    const targetPort = resolveInputPort(doc, target, edge.targetPort);
    if (!sourcePort) {
      issues.push({ edgeId: edge.id, reason: `Output port "${edge.sourcePort}" not found on "${edge.source}"` });
      continue;
    }
    if (!targetPort) {
      issues.push({ edgeId: edge.id, reason: `Input port "${edge.targetPort}" not found on "${edge.target}"` });
      continue;
    }

    const imageInputCount = effectiveImageInputCount(target, doc);
    if (
      !portTypesConnect(sourcePort.type, targetPort.type, {
        nodeType: target.type,
        portId: edge.targetPort,
        imageInputCount,
      })
    ) {
      issues.push({
        edgeId: edge.id,
        reason: `Type mismatch: ${sourcePort.type} → ${targetPort.type}`,
      });
    }

    const targetKey = `${edge.target}:${edge.targetPort}`;
    const multiConnect = isMultiWireInputPort(
      target.type,
      edge.targetPort,
      target.params,
      targetPort.type,
    );
    const edgeKey = `${edge.source}:${edge.sourcePort}:${edge.target}:${edge.targetPort}`;
    if (seenTargets.has(edgeKey)) {
      issues.push({
        edgeId: edge.id,
        reason: `Duplicate connection to "${edge.targetPort}" on "${edge.target}"`,
      });
    }
    seenTargets.add(edgeKey);
    if (!multiConnect && seenTargets.has(targetKey)) {
      issues.push({
        edgeId: edge.id,
        reason: `Input "${edge.targetPort}" on "${edge.target}" has multiple connections`,
      });
    }
    if (!multiConnect) seenTargets.add(targetKey);
  }

  return issues;
}

export interface BlockedInput {
  nodeId: string;
  portId: string;
  portLabel: string;
  reason: 'missing-connection' | 'upstream-not-run';
  upstreamNodeId?: string;
}

function inlinePromptSatisfiesPort(_node: NodeInstance, _portId: string): boolean {
  return false;
}

export interface ExecutionPlan {
  /** Topological order filtered to the nodes that will actually run. */
  order: string[];
  runSet: Set<string>;
  /** Hard blockers — when non-empty the run must not start. */
  blocked: BlockedInput[];
}

function mergeAvailableOutputs(
  doc: WorkflowDocument,
  cachedOutputs: Record<string, NodeOutputs> | undefined,
  workflowInputs: Record<string, PortValue> | undefined,
): Record<string, NodeOutputs> {
  const available: Record<string, NodeOutputs> = {
    ...resolveStaticGraphOutputs(doc, workflowInputs),
  };
  for (const [nodeId, out] of Object.entries(cachedOutputs ?? {})) {
    available[nodeId] = { ...available[nodeId], ...out };
  }
  return available;
}

/** Selected targets plus upstream nodes that still need to execute. */
export function expandRunTargetsRespectingCache(
  doc: WorkflowDocument,
  targets: readonly string[],
  availableOutputs: Record<string, NodeOutputs>,
  workflowInputs: Record<string, PortValue> = {},
): Set<string> {
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const runSet = new Set(targets.filter((id) => nodeById.has(id)));

  function ensureUpstream(nodeId: string) {
    for (const edge of doc.edges) {
      if (edge.target !== nodeId) continue;
      const source = nodeById.get(edge.source);
      if (!source) continue;
      if (isOutputAlreadyAvailable(source, edge.sourcePort, availableOutputs, workflowInputs)) {
        continue;
      }
      if (!runSet.has(source.id)) {
        runSet.add(source.id);
        ensureUpstream(source.id);
      }
    }
  }

  for (const targetId of targets) {
    if (!nodeById.has(targetId)) continue;
    ensureUpstream(targetId);
  }

  return runSet;
}

/**
 * Plan a run for the whole graph or a selection.
 *
 * Hard-block policy (locked decision): a node cannot run if a REQUIRED input
 * is unconnected, or connected to an upstream node whose output is not yet
 * available — including from a prior run, cache, or static source data
 * (e.g. typed Text, Workflow Input test value).
 */
export function planExecution(
  doc: WorkflowDocument,
  opts: {
    targets?: readonly string[];
    cached?: ReadonlySet<string>;
    cachedOutputs?: Record<string, NodeOutputs>;
    workflowInputs?: Record<string, PortValue>;
  } = {},
): ExecutionPlan {
  const order = topologicalOrder(doc);
  const workflowInputs = opts.workflowInputs;
  const availableOutputs = mergeAvailableOutputs(doc, opts.cachedOutputs, workflowInputs);
  const cached = opts.cached ?? new Set(Object.keys(availableOutputs));
  const runSet = opts.targets
    ? expandRunTargetsRespectingCache(doc, opts.targets, availableOutputs, workflowInputs)
    : computeFullWorkflowRunSet(doc);
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));

  const blocked: BlockedInput[] = [];

  for (const id of order) {
    if (!runSet.has(id)) continue;
    const node = nodeById.get(id) as NodeInstance;
    const { inputs } = getPortsForNode(node);

    for (const port of inputs) {
      if (!port.required) continue;
      const edge = doc.edges.find((e) => e.target === id && e.targetPort === port.id);
      if (!edge) {
        if (inlinePromptSatisfiesPort(node, port.id)) continue;
        blocked.push({ nodeId: id, portId: port.id, portLabel: port.label, reason: 'missing-connection' });
        continue;
      }
      const sourceNode = nodeById.get(edge.source);
      if (
        !sourceNode ||
        !isUpstreamOutputAvailable(sourceNode, edge.sourcePort, {
          runSet,
          cached,
          workflowInputs,
          resolved: availableOutputs,
        })
      ) {
        blocked.push({
          nodeId: id,
          portId: port.id,
          portLabel: port.label,
          reason: 'upstream-not-run',
          upstreamNodeId: edge.source,
        });
      }
    }
  }

  return { order: order.filter((id) => runSet.has(id)), runSet, blocked };
}
