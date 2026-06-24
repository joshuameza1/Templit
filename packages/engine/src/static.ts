import {
  getPortsForNode,
  isPersistableNodeOutput,
  NodeType,
  readActiveGenerationOutput,
  readNodeAssetOutput,
  readWorkflowHubBindings,
  sanitizeNodeOutput,
  type NodeInstance,
  type PortTypeId,
  type WorkflowDocument,
} from '@templit/schema';
import { topologicalOrder } from './graph';
import { coerceToPortType, type AssetValue, type NodeOutputs, type PortValue } from './run';
import { parseDelimiter, portValueToString, portValueToStringArray } from './values';

const PURE_DERIVED_TYPES = new Set<string>([
  NodeType.SplitText,
  NodeType.SplitArray,
  NodeType.CombineText,
  NodeType.MakeArray,
  NodeType.Router,
]);

function isPureDerived(type: string): boolean {
  return PURE_DERIVED_TYPES.has(type);
}

/**
 * Nodes that carry their own data (Text, Workflow Input with test value) do not
 * need a prior "run" — their outputs can be read directly from params.
 */
export function getStaticNodeOutputs(
  node: NodeInstance,
  workflowInputs: Record<string, PortValue> = {},
): NodeOutputs | null {
  switch (node.type) {
    case NodeType.Text: {
      const value = node.params.value;
      if (typeof value !== 'string' || value.trim() === '') return null;
      return { text: value };
    }

    case NodeType.WorkflowInput: {
      const name = typeof node.params.name === 'string' ? node.params.name : 'Input';
      const type = (typeof node.params.type === 'string' ? node.params.type : 'string') as PortTypeId;
      const raw = workflowInputs[name] ?? node.params.testValue;
      if (raw === undefined || raw === null || raw === '') return null;
      return { value: coerceToPortType(raw, type) };
    }

    case NodeType.WorkflowInputs: {
      const bindings = readWorkflowHubBindings(node.params);
      const outputs: NodeOutputs = {};
      for (const binding of bindings) {
        const name = binding.name.trim();
        if (!name) continue;
        const raw = workflowInputs[name] ?? binding.testValue;
        if (raw === undefined || raw === null || raw === '') continue;
        outputs[binding.portId] = coerceToPortType(raw, binding.type);
      }
      return Object.keys(outputs).length > 0 ? outputs : null;
    }

    default:
      return null;
  }
}

function getMediaAssetOutputs(node: NodeInstance): NodeOutputs | null {
  const out: NodeOutputs = {};
  if (node.type === NodeType.MediaImage) {
    const image = readNodeAssetOutput(node.params, 'image')?.image;
    if (image) out.image = image as PortValue;
  }
  if (node.type === NodeType.MediaVideo) {
    const video = readNodeAssetOutput(node.params, 'video')?.video;
    if (video) out.video = video as PortValue;
  }
  if (node.type === NodeType.MediaAudio) {
    const audio = readNodeAssetOutput(node.params, 'audio')?.audio;
    if (audio) out.audio = audio as PortValue;
  }
  return Object.keys(out).length > 0 ? out : null;
}

const MEDIA_PORT_IDS = new Set(['image', 'video', 'audio']);

/** Merge cached run outputs with document-backed values (active history index wins for media ports). */
export function mergeResolvableNodeOutputs(
  existing: NodeOutputs | undefined,
  resolved: NodeOutputs,
): NodeOutputs {
  const next: NodeOutputs = { ...(existing ?? {}) };
  for (const [key, value] of Object.entries(resolved)) {
    const incoming = value as PortValue;
    if (!portValuePresent(incoming)) continue;
    const current = next[key] as PortValue | undefined;
    if (MEDIA_PORT_IDS.has(key) || !portValuePresent(current)) {
      next[key] = incoming;
    }
  }
  return next;
}

export function getResolvableImageOutputs(node: NodeInstance): NodeOutputs | null {
  const fromAsset = readNodeAssetOutput(node.params, 'image');
  if (fromAsset?.image) return fromAsset as NodeOutputs;
  return getMediaAssetOutputs(node) ?? getGenerationHistoryOutputs(node);
}

/** Active generation history entry — matches the image shown in the node carousel. */
export function getGenerationHistoryOutputs(node: NodeInstance): NodeOutputs | null {
  const output = readActiveGenerationOutput(node.params);
  if (!output || !isPersistableNodeOutput(output)) return null;
  const out: NodeOutputs = {};
  for (const [key, value] of Object.entries(output)) {
    if (key === '_progress') continue;
    out[key] = value as PortValue;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function getPersistedMediaOutputs(node: NodeInstance): NodeOutputs | null {
  const out: NodeOutputs = {};
  for (const kind of ['image', 'video', 'audio'] as const) {
    const assetOut = readNodeAssetOutput(node.params, kind);
    const portValue = assetOut?.[kind];
    if (portValue) out[kind] = portValue as PortValue;
  }
  const history = getGenerationHistoryOutputs(node);
  if (history) {
    for (const [key, value] of Object.entries(history)) {
      if (!portValuePresent(out[key] as PortValue | undefined)) {
        out[key] = value;
      }
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function seedGenerationHistoryOutputs(
  nodes: readonly NodeInstance[],
  nodeOutputs: Record<string, NodeOutputs>,
): void {
  for (const node of nodes) {
    const resolved = getPersistedMediaOutputs(node);
    if (!resolved) continue;
    nodeOutputs[node.id] = mergeResolvableNodeOutputs(nodeOutputs[node.id], resolved);
  }
}

function portValuePresent(value: PortValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'object' && !Array.isArray(value) && (value as AssetValue).kind === 'asset') {
    return (value as AssetValue).url.trim().length > 0;
  }
  return true;
}

function gatherNodeInputs(
  node: NodeInstance,
  doc: WorkflowDocument,
  outputs: Record<string, NodeOutputs>,
): Record<string, PortValue | undefined> {
  const inputs: Record<string, PortValue | undefined> = {};
  for (const port of getPortsForNode(node).inputs) {
    const edges = doc.edges.filter((e) => e.target === node.id && e.targetPort === port.id);
    if (edges.length === 0) continue;
    if (edges.length > 1) {
      inputs[port.id] = edges.map((e) => outputs[e.source]?.[e.sourcePort]);
    } else {
      inputs[port.id] = outputs[edges[0].source]?.[edges[0].sourcePort];
    }
  }
  return inputs;
}

function computeDerivedOutput(
  node: NodeInstance,
  inputs: Record<string, PortValue | undefined>,
): NodeOutputs | null {
  switch (node.type) {
    case NodeType.SplitText: {
      if (inputs.text === undefined) return null;
      return {
        array: portValueToString(inputs.text).split(parseDelimiter(node.params.delimiter)),
      };
    }

    case NodeType.CombineText: {
      const inputCount = Math.max(2, Number(node.params.inputCount) || 2);
      const separator = typeof node.params.separator === 'string' ? node.params.separator : '';
      const parts: string[] = [];
      for (let i = 1; i <= inputCount; i++) {
        const value = inputs[`text_${i}`];
        if (value !== undefined) parts.push(portValueToString(value));
      }
      if (parts.length === 0) return null;
      return { text: parts.join(separator) };
    }

    case NodeType.MakeArray: {
      const inputCount = Math.max(1, Number(node.params.inputCount) || 2);
      const items: string[] = [];
      for (let i = 1; i <= inputCount; i++) {
        const value = inputs[`text_${i}`];
        if (value !== undefined) items.push(portValueToString(value));
      }
      if (items.length === 0) return null;
      return { array: items };
    }

    case NodeType.SplitArray: {
      if (inputs.array === undefined) return null;
      const items = portValueToStringArray(inputs.array);
      const outputs: NodeOutputs = {};
      for (let i = 0; i < items.length; i++) {
        outputs[`item_${i + 1}`] = items[i]!;
      }
      return outputs;
    }

    case NodeType.Router: {
      if (inputs.value === undefined) return null;
      return { value: inputs.value };
    }

    default:
      return null;
  }
}

/**
 * Resolve outputs for source nodes and pure transforms (split/combine/make-array)
 * without executing the graph.
 */
export function resolveStaticGraphOutputs(
  doc: WorkflowDocument,
  workflowInputs: Record<string, PortValue> = {},
): Record<string, NodeOutputs> {
  return resolveLiveGraphOutputs(doc, { workflowInputs });
}

/**
 * Canvas live preview: static sources, saved generations, active run outputs,
 * then re-derive utility nodes (Combine Text, etc.) in dependency order.
 */
export function resolveLiveGraphOutputs(
  doc: WorkflowDocument,
  opts: {
    workflowInputs?: Record<string, PortValue>;
    runOutputs?: Record<string, NodeOutputs>;
  } = {},
): Record<string, NodeOutputs> {
  const outputs: Record<string, NodeOutputs> = {};
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const workflowInputs = opts.workflowInputs ?? {};

  seedStaticOutputs(doc.nodes, outputs, workflowInputs);
  seedGenerationHistoryOutputs(doc.nodes, outputs);

  for (const node of doc.nodes) {
    const generation = readActiveGenerationOutput(node.params);
    if (!generation || !isPersistableNodeOutput(generation)) continue;
    const clean = sanitizeNodeOutput(generation) as NodeOutputs;
    outputs[node.id] = { ...outputs[node.id], ...clean };
  }

  for (const [nodeId, out] of Object.entries(opts.runOutputs ?? {})) {
    if (!out || Object.keys(out).length === 0) continue;
    outputs[nodeId] = { ...outputs[nodeId], ...out };
  }

  for (const nodeId of topologicalOrder(doc)) {
    const node = nodeById.get(nodeId);
    if (!node || !isPureDerived(node.type)) continue;
    const derived = computeDerivedOutput(node, gatherNodeInputs(node, doc, outputs));
    if (derived) outputs[nodeId] = derived;
  }

  return outputs;
}

/** Merge static + derived outputs into a cache used for planning and execution. */
export function hydrateResolvableOutputs(
  doc: WorkflowDocument,
  nodeOutputs: Record<string, NodeOutputs>,
  workflowInputs: Record<string, PortValue> = {},
): void {
  seedGenerationHistoryOutputs(doc.nodes, nodeOutputs);
  const resolved = resolveLiveGraphOutputs(doc, { workflowInputs });
  for (const [nodeId, out] of Object.entries(resolved)) {
    const node = doc.nodes.find((n) => n.id === nodeId);
    if (node && isPureDerived(node.type)) {
      nodeOutputs[nodeId] = out;
    } else {
      nodeOutputs[nodeId] = mergeResolvableNodeOutputs(nodeOutputs[nodeId], out);
    }
  }
  // Text node params always win over cached run outputs (prompt edits must reach the worker).
  for (const node of doc.nodes) {
    if (node.type !== NodeType.Text) continue;
    const staticOut = getStaticNodeOutputs(node, workflowInputs);
    if (staticOut?.text !== undefined) {
      nodeOutputs[node.id] = { ...nodeOutputs[node.id], text: staticOut.text };
    }
  }
}

/** True when `source` already has a usable value on `sourcePort` (cache, history, static, media). */
export function isOutputAlreadyAvailable(
  source: NodeInstance,
  sourcePort: string,
  availableOutputs: Record<string, NodeOutputs>,
  workflowInputs: Record<string, PortValue> = {},
): boolean {
  const fromResolved = availableOutputs[source.id];
  if (fromResolved && portValuePresent(fromResolved[sourcePort])) return true;

  const staticOut = getStaticNodeOutputs(source, workflowInputs);
  if (staticOut && portValuePresent(staticOut[sourcePort])) return true;

  const historyOut = getGenerationHistoryOutputs(source);
  if (historyOut && portValuePresent(historyOut[sourcePort])) return true;

  const mediaOut = getMediaAssetOutputs(source);
  if (mediaOut && portValuePresent(mediaOut[sourcePort])) return true;

  return false;
}

/** True when an upstream node can supply `sourcePort` for a planned run. */
export function isUpstreamOutputAvailable(
  source: NodeInstance,
  sourcePort: string,
  opts: {
    runSet: Set<string>;
    cached?: ReadonlySet<string>;
    workflowInputs?: Record<string, PortValue>;
    resolved?: Record<string, NodeOutputs>;
  },
): boolean {
  const resolved = opts.resolved ?? {};
  if (isOutputAlreadyAvailable(source, sourcePort, resolved, opts.workflowInputs)) {
    return true;
  }
  if (opts.runSet.has(source.id)) return true;
  return false;
}

/** Seed nodeOutputs for all source nodes that already hold data. */
export function seedStaticOutputs(
  nodes: readonly NodeInstance[],
  nodeOutputs: Record<string, NodeOutputs>,
  workflowInputs: Record<string, PortValue> = {},
): void {
  for (const node of nodes) {
    if (nodeOutputs[node.id]) continue;
    const staticOut = getStaticNodeOutputs(node, workflowInputs);
    if (staticOut) nodeOutputs[node.id] = staticOut;
  }
}
