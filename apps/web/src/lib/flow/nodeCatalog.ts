import {
  clearNodeAssetParams,
  getPortsForNode,
  NodeType,
  portTypesMatch,
  readWorkflowHubBindings,
  routerInputAccepts,
  WORKFLOW_HUB_DROP_PORT,
  type NodeInstance,
  type PortTypeId,
} from '@templit/schema';

export interface NodeCatalogItem {
  id: string;
  type: string;
  label: string;
  description?: string;
  category: 'core' | 'utility' | 'io' | 'nested';
  defaultParams: Record<string, unknown>;
  /** When set, only show if this port type can connect (strict match). */
  connectPortType?: PortTypeId;
  /** When connecting from a source handle, pick this input port id if present. */
  connectTargetPortId?: string;
  /** When connecting from a target handle, pick this output port id if present. */
  connectSourcePortId?: string;
}

function stubNode(type: string, params: Record<string, unknown>): NodeInstance {
  return { id: '__catalog__', type, position: { x: 0, y: 0 }, params };
}

export const BASE_NODE_CATALOG: NodeCatalogItem[] = [
  {
    id: 'text',
    type: NodeType.Text,
    label: 'Text',
    description: 'Type prompts, labels, or templates',
    category: 'core',
    defaultParams: { value: '' },
  },
  {
    id: 'assistant',
    type: NodeType.Assistant,
    label: 'Assistant',
    description: 'LLM — Atlas Cloud or local ComfyUI Qwen-VL',
    category: 'core',
    defaultParams: {
      model: '',
      modelSource: 'api',
      imageInputs: 1,
    },
  },
  {
    id: 'image-generator',
    type: NodeType.ImageGenerator,
    label: 'Image Generator',
    description: 'Text or image-to-image — API or ComfyUI on your LAN',
    category: 'core',
    defaultParams: {
      model: '',
      modelSource: 'api',
      aspectRatio: '1:1',
      resolutionTier: '1K',
      prompt: '',
      batchCount: 1,
      imageInputs: 1,
    },
  },
  {
    id: 'video-generator',
    type: NodeType.VideoGenerator,
    label: 'Video Generator',
    description: 'Text or image-to-video — Seedance / Kling API or ComfyUI Wan',
    category: 'core',
    defaultParams: {
      model: '',
      modelSource: 'api',
      prompt: '',
      batchCount: 1,
      aspectRatio: '16:9',
      videoResolution: '720p',
      duration: 5,
      generateAudio: true,
      imageInputs: 3,
      videoInputs: 1,
      audioInputs: 1,
      steps: 4,
      width: 832,
      height: 480,
      length: 81,
    },
  },
  {
    id: 'media-image',
    type: NodeType.MediaImage,
    label: 'Image',
    description: 'Image asset — choose from library or upload after placing',
    category: 'io',
    defaultParams: { ...clearNodeAssetParams() },
    connectSourcePortId: 'image',
  },
  {
    id: 'media-video',
    type: NodeType.MediaVideo,
    label: 'Video',
    description: 'Video asset — choose from library or upload after placing',
    category: 'io',
    defaultParams: { ...clearNodeAssetParams() },
    connectSourcePortId: 'video',
  },
  {
    id: 'media-audio',
    type: NodeType.MediaAudio,
    label: 'Audio',
    description: 'Audio asset — choose from library or upload after placing',
    category: 'io',
    defaultParams: { ...clearNodeAssetParams() },
    connectSourcePortId: 'audio',
  },
  {
    id: 'combine-text',
    type: NodeType.CombineText,
    label: 'Combine Text',
    description: 'Join multiple strings with a separator',
    category: 'utility',
    defaultParams: { inputCount: 2, separator: '' },
  },
  {
    id: 'split-text',
    type: NodeType.SplitText,
    label: 'Split Text',
    description: 'Split one string into a string array',
    category: 'utility',
    defaultParams: { delimiter: '\\n' },
  },
  {
    id: 'make-array',
    type: NodeType.MakeArray,
    label: 'Make Array',
    description: 'Collect strings into a string array',
    category: 'utility',
    defaultParams: { inputCount: 2 },
  },
  {
    id: 'split-array',
    type: NodeType.SplitArray,
    label: 'Split Array',
    description: 'Expand a string array into items',
    category: 'utility',
    defaultParams: { itemCount: 0 },
  },
  {
    id: 'router',
    type: NodeType.Router,
    label: 'Router',
    description: 'Pass one value through to many outputs',
    category: 'utility',
    defaultParams: { routedType: '' },
    connectTargetPortId: 'value',
  },
  {
    id: 'workflow-inputs',
    type: NodeType.WorkflowInputs,
    label: 'Workflow Inputs',
    description: 'Expose graph inputs when publishing',
    category: 'io',
    defaultParams: { bindings: [] },
  },
  {
    id: 'workflow-outputs',
    type: NodeType.WorkflowOutputs,
    label: 'Workflow Outputs',
    description: 'Expose graph outputs when publishing',
    category: 'io',
    defaultParams: { bindings: [] },
  },
];

export interface ConnectFilter {
  /** Port type on the wire being dragged. */
  portType: PortTypeId;
  /** Handle the drag started from. */
  handleKind: 'source' | 'target';
  nodeId: string;
  handleId: string;
}

/** Nodes whose compatible port matches `filter.portType` (strict). */
export function filterCatalogForConnection(
  items: NodeCatalogItem[],
  filter: ConnectFilter,
): NodeCatalogItem[] {
  return items.filter((item) => {
    if (item.type === NodeType.Router && filter.handleKind === 'source') return true;
    const ports = getPortsForNode(stubNode(item.type, item.defaultParams));
    if (filter.handleKind === 'source') {
      return ports.inputs.some((p) => portTypesMatch(p.type, filter.portType));
    }
    return ports.outputs.some((p) => portTypesMatch(p.type, filter.portType));
  });
}

export function filterCatalogByQuery(items: NodeCatalogItem[], query: string): NodeCatalogItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.description?.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q),
  );
}

export function pickConnectPorts(
  node: NodeInstance,
  filter: ConnectFilter,
  occupiedTargetKeys: ReadonlySet<string>,
): { source: string; sourceHandle: string; target: string; targetHandle: string } | null {
  const ports = getPortsForNode(node);

  if (filter.handleKind === 'source') {
    if (node.type === NodeType.Router) {
      if (!routerInputAccepts(node, filter.portType)) return null;
      if (occupiedTargetKeys.has(`${node.id}:value`)) return null;
      return {
        source: filter.nodeId,
        sourceHandle: filter.handleId,
        target: node.id,
        targetHandle: 'value',
      };
    }

    const candidates = ports.inputs
      .filter((p) => portTypesMatch(p.type, filter.portType))
      .sort((a, b) => Number(b.required) - Number(a.required));
    const port = candidates.find((p) => !occupiedTargetKeys.has(`${node.id}:${p.id}`));
    if (!port) return null;
    return {
      source: filter.nodeId,
      sourceHandle: filter.handleId,
      target: node.id,
      targetHandle: port.id,
    };
  }

  const candidates = ports.outputs.filter((p) => portTypesMatch(p.type, filter.portType));
  const port = candidates[0];
  if (!port) return null;
  if (occupiedTargetKeys.has(`${filter.nodeId}:${filter.handleId}`)) return null;
  return {
    source: node.id,
    sourceHandle: port.id,
    target: filter.nodeId,
    targetHandle: filter.handleId,
  };
}

export function resolvePortType(node: NodeInstance, handleKind: 'source' | 'target', handleId: string): PortTypeId | null {
  if (handleId === WORKFLOW_HUB_DROP_PORT) return 'string';

  if (node.type === NodeType.WorkflowInputs && handleKind === 'source') {
    return readWorkflowHubBindings(node.params).find((b) => b.portId === handleId)?.type ?? null;
  }
  if (node.type === NodeType.WorkflowOutputs && handleKind === 'target') {
    return readWorkflowHubBindings(node.params).find((b) => b.portId === handleId)?.type ?? null;
  }

  const ports = getPortsForNode(node);
  if (handleKind === 'source') {
    return ports.outputs.find((p) => p.id === handleId)?.type ?? null;
  }
  return ports.inputs.find((p) => p.id === handleId)?.type ?? null;
}
