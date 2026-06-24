import {
  getNodeDisplayName,
  getPortsForNode,
  NodeType,
  portTypesMatch,
  type NodeInstance,
  type PortSpec,
  type PortTypeId,
  type WorkflowDocument,
} from '@templit/schema';

const SETUP_EXCLUDED_TYPES = new Set<string>([
  NodeType.WorkflowInput,
  NodeType.WorkflowOutput,
  NodeType.Subworkflow,
]);

function nodeById(doc: WorkflowDocument): Map<string, NodeInstance> {
  return new Map(doc.nodes.map((n) => [n.id, n]));
}

function occupiedTargetPorts(doc: WorkflowDocument): Set<string> {
  const keys = new Set<string>();
  for (const edge of doc.edges) {
    keys.add(`${edge.target}:${edge.targetPort}`);
  }
  return keys;
}

function portsBoundToWorkflowInputs(doc: WorkflowDocument): Set<string> {
  const keys = new Set<string>();
  for (const edge of doc.edges) {
    const source = doc.nodes.find((n) => n.id === edge.source);
    if (source?.type === NodeType.WorkflowInput) {
      keys.add(`${edge.target}:${edge.targetPort}`);
    }
  }
  return keys;
}

function portsBoundToWorkflowOutputs(doc: WorkflowDocument): Set<string> {
  const keys = new Set<string>();
  for (const edge of doc.edges) {
    const target = doc.nodes.find((n) => n.id === edge.target);
    if (target?.type === NodeType.WorkflowOutput) {
      keys.add(`${edge.source}:${edge.sourcePort}`);
    }
  }
  return keys;
}

export interface ExposablePort {
  nodeId: string;
  portId: string;
  label: string;
  type: PortTypeId;
}

/** Input ports on a node that can be exposed as workflow inputs. */
export function exposableInputPorts(doc: WorkflowDocument, nodeId: string): ExposablePort[] {
  const node = nodeById(doc).get(nodeId);
  if (!node || SETUP_EXCLUDED_TYPES.has(node.type)) return [];

  const occupied = occupiedTargetPorts(doc);
  const alreadyBound = portsBoundToWorkflowInputs(doc);
  const ports = getPortsForNode(node).inputs;

  return ports
    .filter((port) => {
      const key = `${nodeId}:${port.id}`;
      if (alreadyBound.has(key)) return false;
      if (occupied.has(key)) return false;
      return true;
    })
    .map((port) => ({
      nodeId,
      portId: port.id,
      label: port.label,
      type: port.type,
    }));
}

/** Output ports on a node that can be exposed as workflow outputs. */
export function exposableOutputPorts(doc: WorkflowDocument, nodeId: string): ExposablePort[] {
  const node = nodeById(doc).get(nodeId);
  if (!node || SETUP_EXCLUDED_TYPES.has(node.type)) return [];

  const alreadyBound = portsBoundToWorkflowOutputs(doc);
  const ports = getPortsForNode(node).outputs;

  return ports
    .filter((port) => !alreadyBound.has(`${nodeId}:${port.id}`))
    .map((port) => ({
      nodeId,
      portId: port.id,
      label: port.label,
      type: port.type,
    }));
}

export function canExposeNodeForSetup(
  doc: WorkflowDocument,
  nodeId: string,
  mode: 'input' | 'output',
): boolean {
  const node = nodeById(doc).get(nodeId);
  if (!node) return false;
  if (node.type === NodeType.WorkflowInput) return mode === 'input';
  if (node.type === NodeType.WorkflowOutput) return mode === 'output';
  if (SETUP_EXCLUDED_TYPES.has(node.type)) return false;
  return mode === 'input'
    ? exposableInputPorts(doc, nodeId).length > 0
    : exposableOutputPorts(doc, nodeId).length > 0;
}

export function defaultWorkflowPortName(
  doc: WorkflowDocument,
  nodeId: string,
  port: PortSpec,
): string {
  const node = nodeById(doc).get(nodeId);
  if (!node) return port.label;
  const nodeName = getNodeDisplayName(node, doc.nodes);
  if (port.label === nodeName || port.label === 'Input' || port.label === 'Output') {
    return nodeName;
  }
  return `${nodeName} — ${port.label}`;
}

export function suggestIONodePosition(
  target: NodeInstance,
  handleKind: 'source' | 'target',
  handleId: string,
): { x: number; y: number } {
  const offsetX = handleKind === 'target' ? -380 : 380;
  const handleIndex = handleId.includes('_') ? Number(handleId.split('_').pop()) || 0 : 0;
  return {
    x: target.position.x + offsetX,
    y: target.position.y + Math.max(0, handleIndex - 1) * 48,
  };
}

export function isWorkflowSetupNodeType(type: string): boolean {
  return type === NodeType.WorkflowInput || type === NodeType.WorkflowOutput;
}

export function workflowInputEdgeValid(
  sourceType: PortTypeId,
  targetType: PortTypeId,
): boolean {
  return portTypesMatch(sourceType, targetType);
}
