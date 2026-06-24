import type { Edge, Node } from '@xyflow/react';
import {
  getPortsForNode,
  portColor,
  NodeType,
  routerRoutedType,
  ROUTER_UNROUTED_COLOR,
  type EdgeInstance,
  type NodeInstance,
  type PortTypeId,
  type WorkflowDocument,
} from '@templit/schema';

/** Data carried by every Templit canvas node. */
export interface TemplitNodeData extends Record<string, unknown> {
  params: Record<string, unknown>;
}

export type CanvasNode = Node<TemplitNodeData>;

export const TEMPLIT_FLOW_NODE_CLASS = 'templit-flow-node';
export const TEMPLIT_DRAG_HANDLE = '.templit-card';

/** React Flow shell — narrow hit area to card + handles (not port label gutters). */
export function templitFlowNodeShell(): Pick<CanvasNode, 'className' | 'dragHandle'> {
  return {
    className: TEMPLIT_FLOW_NODE_CLASS,
    dragHandle: TEMPLIT_DRAG_HANDLE,
  };
}

/** Map workflow document node types → React Flow component types. */
const RF_TYPE: Record<string, string> = {
  [NodeType.Text]: 'templitText',
  [NodeType.Assistant]: 'templitAssistant',
  [NodeType.ImageGenerator]: 'templitImageGenerator',
  [NodeType.VideoGenerator]: 'templitVideoGenerator',
  [NodeType.CombineText]: 'templitCombineText',
  [NodeType.SplitText]: 'templitSplitText',
  [NodeType.MakeArray]: 'templitMakeArray',
  [NodeType.SplitArray]: 'templitSplitArray',
  [NodeType.Router]: 'templitRouter',
  [NodeType.WorkflowInput]: 'templitInput',
  [NodeType.WorkflowOutput]: 'templitOutput',
  [NodeType.WorkflowInputs]: 'templitWorkflowInputs',
  [NodeType.WorkflowOutputs]: 'templitWorkflowOutputs',
  [NodeType.Subworkflow]: 'templitSubworkflow',
  [NodeType.MediaImage]: 'templitMediaImage',
  [NodeType.MediaVideo]: 'templitMediaVideo',
  [NodeType.MediaAudio]: 'templitMediaAudio',
};

const DOC_TYPE: Record<string, string> = Object.fromEntries(
  Object.entries(RF_TYPE).map(([docType, rfType]) => [rfType, docType]),
);

export function docTypeOf(node: Pick<CanvasNode, 'type'>): string {
  return DOC_TYPE[node.type ?? ''] ?? 'text';
}

export function rfTypeOf(docType: string): string {
  return RF_TYPE[docType] ?? 'templitText';
}

export function toNodeInstance(node: CanvasNode): NodeInstance {
  return {
    id: node.id,
    type: docTypeOf(node),
    position: { x: node.position.x, y: node.position.y },
    params: node.data.params ?? {},
  };
}

/** Stroke color for a wire leaving `sourceHandle` on `instance`. */
export function sourcePortStrokeColor(instance: NodeInstance, sourceHandle: string): string {
  if (instance.type === NodeType.Router && sourceHandle === 'value') {
    const routed = routerRoutedType(instance);
    return routed ? portColor(routed) : ROUTER_UNROUTED_COLOR;
  }
  const ports = getPortsForNode(instance);
  const spec = ports.outputs.find((p) => p.id === sourceHandle);
  return spec ? portColor(spec.type) : ROUTER_UNROUTED_COLOR;
}

export function edgeStyleFor(source: CanvasNode, sourcePort: string): { stroke: string; strokeWidth: number } {
  return { stroke: sourcePortStrokeColor(toNodeInstance(source), sourcePort), strokeWidth: 1.5 };
}

export function docToFlow(doc: WorkflowDocument): { nodes: CanvasNode[]; edges: Edge[] } {
  const nodes: CanvasNode[] = doc.nodes.map((n) => ({
    id: n.id,
    type: rfTypeOf(n.type),
    position: n.position,
    data: { params: n.params },
    ...templitFlowNodeShell(),
  }));

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const edges: Edge[] = doc.edges.map((e) => {
    const source = nodeById.get(e.source);
    return {
      id: e.id,
      source: e.source,
      sourceHandle: e.sourcePort,
      target: e.target,
      targetHandle: e.targetPort,
      style: source ? edgeStyleFor(source, e.sourcePort) : undefined,
    };
  });

  return { nodes, edges };
}

export function flowToDoc(nodes: CanvasNode[], edges: Edge[]): WorkflowDocument {
  const docNodes: NodeInstance[] = nodes.map(toNodeInstance);
  const docEdges: EdgeInstance[] = edges.map((e) => ({
    id: e.id,
    source: e.source,
    sourcePort: e.sourceHandle ?? '',
    target: e.target,
    targetPort: e.targetHandle ?? '',
  }));
  return { schemaVersion: 1, nodes: docNodes, edges: docEdges };
}

let counter = 0;

export function newNodeId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}
