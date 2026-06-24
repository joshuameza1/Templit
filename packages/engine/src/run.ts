import {
  getNodeDisplayName,
  getPortsForNode,
  nodeAssetToOutput,
  NodeType,
  parsePortType,
  readNodeAsset,
  readWorkflowHubBindings,
  type NodeInstance,
  type PortTypeId,
  type WorkflowDocument,
} from '@templit/schema';
import { hydrateResolvableOutputs } from './static';
import { resolveWiredImagePortValue } from './imageInputs';
import { parseDelimiter, portValueToString, portValueToStringArray } from './values';
import { planExecution, type BlockedInput } from './validate';

const SOURCE_NODE_TYPES = new Set<string>([
  NodeType.Text,
  NodeType.MediaImage,
  NodeType.MediaVideo,
  NodeType.MediaAudio,
  NodeType.WorkflowInput,
  NodeType.WorkflowInputs,
]);

function outputReady(node: NodeInstance, outputs: NodeOutputs | undefined): boolean {
  if (!outputs) return false;
  for (const port of getPortsForNode(node).outputs) {
    const value = outputs[port.id];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      if (value.length > 0) return true;
      continue;
    }
    if (typeof value === 'object' && !Array.isArray(value) && (value as AssetValue).kind === 'asset') {
      if ((value as AssetValue).url.length > 0) return true;
      continue;
    }
    return true;
  }
  return false;
}

/** Prefer live Text node params over stale cached `text` outputs when wiring prompts. */
function wiredTextFromDocument(
  doc: WorkflowDocument,
  sourceId: string,
  sourcePort: string,
): string | undefined {
  const source = doc.nodes.find((n) => n.id === sourceId);
  if (source?.type === NodeType.Text && sourcePort === 'text') {
    const value = typeof source.params.value === 'string' ? source.params.value.trim() : '';
    if (value) return value;
  }
  return undefined;
}

function mediaExecutor(kind: 'image' | 'video' | 'audio'): NodeExecutor {
  return async ({ node }) => {
    const asset = readNodeAsset(node.params, kind);
    if (!asset) {
      const label = kind.charAt(0).toUpperCase() + kind.slice(1);
      throw new Error(`${label} node has no asset — choose from library or upload`);
    }
    return nodeAssetToOutput(asset) as NodeOutputs;
  };
}

/** A media value flowing through the graph (URL-backed in v1). */
export interface AssetValue {
  kind: 'asset';
  url: string;
  mime?: string;
  /** When set, downstream ComfyUI nodes can reuse this file without re-uploading. */
  comfy?: {
    filename: string;
    subfolder?: string;
    type?: string;
    baseUrl?: string;
  };
}

export type PortValue = string | number | boolean | AssetValue | PortValue[];

export type NodeOutputs = Record<string, PortValue>;

export interface NodeProgressUpdate {
  message: string;
  value?: number;
  max?: number;
}

export interface RunEvents {
  onNodeStart?(nodeId: string): void | Promise<void>;
  onNodeProgress?(nodeId: string, progress: NodeProgressUpdate): void | Promise<void>;
  onNodeSuccess?(nodeId: string, outputs: NodeOutputs): void | Promise<void>;
  onNodeError?(nodeId: string, error: Error): void | Promise<void>;
}

export interface ExecutionContext {
  /** Workflow-level inputs keyed by input NAME (as published). */
  workflowInputs: Record<string, PortValue>;
  /** Workflow document — set by executeWorkflow for @mention image resolution. */
  document?: WorkflowDocument;
  /** Outputs collected so far — set by executeWorkflow for @mention image resolution. */
  nodeOutputs?: Record<string, NodeOutputs>;
  /** Resolve a decrypted provider credential (e.g. 'atlas-cloud'). */
  getCredential(provider: string): Promise<string | null>;
  /** Execute a published sub-workflow version. Provided by the host (worker). */
  runSubworkflow?(
    workflowVersionId: string,
    inputs: Record<string, PortValue>,
  ): Promise<Record<string, PortValue>>;
  /** Copy a remote generation URL into workspace storage; returns the stored URL. */
  persistRemoteAsset?(opts: {
    nodeId: string;
    url: string;
    mime?: string;
  }): Promise<string>;
  /** Load reference media bytes (Supabase storage, ComfyUI view URLs, etc.). */
  fetchAssetBytes?(url: string): Promise<Uint8Array>;
  /** When true, Atlas Cloud nodes return request previews instead of calling the API. */
  atlasDryRun?: boolean;
  events?: RunEvents;
  reportNodeProgress?(nodeId: string, progress: NodeProgressUpdate): void | Promise<void>;
}

export interface PortInputEdge {
  source: string;
  sourcePort: string;
  sourceLabel: string;
}

export interface ExecutorArgs {
  node: NodeInstance;
  inputs: Record<string, PortValue | undefined>;
  inputEdges?: Record<string, PortInputEdge[]>;
  ctx: ExecutionContext;
}

export type NodeExecutor = (args: ExecutorArgs) => Promise<NodeOutputs>;

export class ExecutionBlockedError extends Error {
  blocked: BlockedInput[];

  constructor(blocked: BlockedInput[]) {
    super(
      'Run blocked — missing required inputs: ' +
        blocked.map((b) => `${b.nodeId}.${b.portLabel} (${b.reason})`).join('; '),
    );
    this.name = 'ExecutionBlockedError';
    this.blocked = blocked;
  }
}

export interface ExecuteResult {
  nodeOutputs: Record<string, NodeOutputs>;
  /** Values collected from workflow-output nodes, keyed by output name. */
  workflowOutputs: Record<string, PortValue>;
  order: string[];
}

/**
 * Execute a workflow (or a selection of its nodes) in dependency order.
 * Throws ExecutionBlockedError when required inputs cannot be satisfied.
 */
export async function executeWorkflow(opts: {
  doc: WorkflowDocument;
  executors: Record<string, NodeExecutor>;
  ctx: ExecutionContext;
  targets?: readonly string[];
  cachedOutputs?: Record<string, NodeOutputs>;
}): Promise<ExecuteResult> {
  const { doc, executors } = opts;
  const cachedOutputs = opts.cachedOutputs ?? {};

  const nodeOutputs: Record<string, NodeOutputs> = { ...cachedOutputs };
  hydrateResolvableOutputs(doc, nodeOutputs, opts.ctx.workflowInputs);

  const ctx: ExecutionContext = {
    ...opts.ctx,
    document: doc,
    nodeOutputs,
  };

  const plan = planExecution(doc, {
    targets: opts.targets,
    cached: new Set(Object.keys(nodeOutputs)),
    cachedOutputs: nodeOutputs,
    workflowInputs: ctx.workflowInputs,
  });
  if (plan.blocked.length > 0) throw new ExecutionBlockedError(plan.blocked);

  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const workflowOutputs: Record<string, PortValue> = {};

  for (const nodeId of plan.order) {
    const node = nodeById.get(nodeId)!;

    if (SOURCE_NODE_TYPES.has(node.type) && outputReady(node, nodeOutputs[nodeId])) {
      await ctx.events?.onNodeStart?.(nodeId);
      await ctx.events?.onNodeSuccess?.(nodeId, nodeOutputs[nodeId]!);
      continue;
    }

    const executor = executors[node.type];
    if (!executor) throw new Error(`No executor registered for node type "${node.type}"`);

    const inputs: Record<string, PortValue | undefined> = {};
    const inputEdges: Record<string, PortInputEdge[]> = {};

    for (const port of getPortsForNode(node).inputs) {
      const edges = doc.edges.filter((e) => e.target === nodeId && e.targetPort === port.id);

      if (edges.length > 0) {
        const edgeMeta = edges.map((e) => ({
          source: e.source,
          sourcePort: e.sourcePort,
          sourceLabel: getNodeDisplayName(nodeById.get(e.source)!, doc.nodes),
        }));

        if (edges.length > 1) {
          const values = edges.map(
            (e) =>
              resolveWiredImagePortValue(doc, e.source, e.sourcePort, nodeOutputs) ??
              nodeOutputs[e.source]?.[e.sourcePort],
          );
          if (values.some((v) => v !== undefined)) inputs[port.id] = values as PortValue[];
          inputEdges[port.id] = edgeMeta;
        } else {
          if (port.id === 'prompt') {
            const fromDoc = wiredTextFromDocument(doc, edges[0].source, edges[0].sourcePort);
            if (fromDoc) {
              inputs[port.id] = fromDoc;
              inputEdges[port.id] = edgeMeta;
            } else {
              inputs[port.id] =
                resolveWiredImagePortValue(doc, edges[0].source, edges[0].sourcePort, nodeOutputs) ??
                nodeOutputs[edges[0].source]?.[edges[0].sourcePort];
              inputEdges[port.id] = edgeMeta;
            }
          } else {
            inputs[port.id] =
              resolveWiredImagePortValue(doc, edges[0].source, edges[0].sourcePort, nodeOutputs) ??
              nodeOutputs[edges[0].source]?.[edges[0].sourcePort];
            inputEdges[port.id] = edgeMeta;
          }
        }

        if (
          port.id === 'prompt' &&
          (node.type === NodeType.ImageGenerator || node.type === NodeType.VideoGenerator)
        ) {
          const wired = portValueToString(inputs[port.id] as PortValue | undefined).trim();
          if (!wired) inputs[port.id] = undefined;
        }
        continue;
      }

      if (
        port.id === 'prompt' &&
        (node.type === NodeType.ImageGenerator || node.type === NodeType.VideoGenerator)
      ) {
        continue;
      }
    }

    await ctx.events?.onNodeStart?.(nodeId);
    try {
      const outputs = await executor({ node, inputs, inputEdges, ctx });
      nodeOutputs[nodeId] = outputs;

      if (node.type === NodeType.WorkflowOutput) {
        const name = typeof node.params.name === 'string' ? node.params.name : nodeId;
        if (outputs.value !== undefined) workflowOutputs[name] = outputs.value;
      }

      if (node.type === NodeType.WorkflowOutputs) {
        const bindings = readWorkflowHubBindings(node.params);
        for (const binding of bindings) {
          const name = binding.name.trim();
          if (!name) continue;
          const value = outputs[binding.portId];
          if (value !== undefined) workflowOutputs[name] = value;
        }
      }

      await ctx.events?.onNodeSuccess?.(nodeId, outputs);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      await ctx.events?.onNodeError?.(nodeId, error);
      throw new Error(`Node "${nodeId}" failed: ${error.message}`);
    }
  }

  return { nodeOutputs, workflowOutputs, order: plan.order };
}

// ── Built-in executors (pure — no I/O) ─────────────────────────────

/** Convert a raw workflow input / test value to a typed PortValue. */
export function coerceToPortType(raw: unknown, type: PortTypeId): PortValue {
  const { base, isArray } = parsePortType(type);
  if (isArray) {
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.map((v) => coerceToPortType(v, base) as PortValue);
  }
  switch (base) {
    case 'string':
      return String(raw ?? '');
    case 'integer':
      return Math.trunc(Number(raw) || 0);
    case 'boolean':
      return raw === true || raw === 'true';
    case 'image':
    case 'video':
    case 'audio': {
      if (raw && typeof raw === 'object' && (raw as AssetValue).kind === 'asset') {
        return raw as AssetValue;
      }
      return { kind: 'asset', url: String(raw ?? '') };
    }
  }
}

export function createBuiltinExecutors(): Record<string, NodeExecutor> {
  return {
    [NodeType.Text]: async ({ node }) => ({
      text: String(node.params.value ?? ''),
    }),

    [NodeType.MediaImage]: mediaExecutor('image'),
    [NodeType.MediaVideo]: mediaExecutor('video'),
    [NodeType.MediaAudio]: mediaExecutor('audio'),

    [NodeType.CombineText]: async ({ node, inputs }) => {
      const inputCount = Math.max(2, Number(node.params.inputCount) || 2);
      const separator = typeof node.params.separator === 'string' ? node.params.separator : '';
      const parts: string[] = [];
      for (let i = 1; i <= inputCount; i++) {
        const value = inputs[`text_${i}`];
        if (value !== undefined) parts.push(portValueToString(value));
      }
      return { text: parts.join(separator) };
    },

    [NodeType.SplitText]: async ({ node, inputs }) => {
      const text = portValueToString(inputs.text);
      const delimiter = parseDelimiter(node.params.delimiter);
      return { array: text.split(delimiter) };
    },

    [NodeType.MakeArray]: async ({ node, inputs }) => {
      const inputCount = Math.max(1, Number(node.params.inputCount) || 2);
      const items: string[] = [];
      for (let i = 1; i <= inputCount; i++) {
        const value = inputs[`text_${i}`];
        if (value !== undefined) items.push(portValueToString(value));
      }
      return { array: items };
    },

    [NodeType.SplitArray]: async ({ inputs }) => {
      const items = portValueToStringArray(inputs.array);
      const outputs: NodeOutputs = {};
      for (let i = 0; i < items.length; i++) {
        outputs[`item_${i + 1}`] = items[i]!;
      }
      return outputs;
    },

    [NodeType.Router]: async ({ inputs }) => {
      if (inputs.value === undefined) return {} as NodeOutputs;
      return { value: inputs.value };
    },

    [NodeType.WorkflowInput]: async ({ node, ctx }) => {
      const name = typeof node.params.name === 'string' ? node.params.name : 'Input';
      const type = (typeof node.params.type === 'string' ? node.params.type : 'string') as PortTypeId;
      const required = node.params.required !== false;
      const raw = ctx.workflowInputs[name] ?? node.params.testValue;
      const empty: NodeOutputs = {};
      if (raw === undefined || raw === null || raw === '') {
        if (required) throw new Error(`Workflow input "${name}" has no value`);
        return empty;
      }
      return { value: coerceToPortType(raw, type) };
    },

    [NodeType.WorkflowInputs]: async ({ node, ctx }) => {
      const bindings = readWorkflowHubBindings(node.params);
      const outputs: NodeOutputs = {};
      for (const binding of bindings) {
        const name = binding.name.trim() || 'Input';
        const raw = ctx.workflowInputs[name] ?? binding.testValue;
        if (raw === undefined || raw === null || raw === '') {
          if (binding.required) throw new Error(`Workflow input "${name}" has no value`);
          continue;
        }
        outputs[binding.portId] = coerceToPortType(raw, binding.type);
      }
      return outputs;
    },

    [NodeType.WorkflowOutput]: async ({ inputs }) => {
      const outputs: NodeOutputs = {};
      if (inputs.value !== undefined) outputs.value = inputs.value;
      return outputs;
    },

    [NodeType.WorkflowOutputs]: async ({ inputs }) => {
      const outputs: NodeOutputs = {};
      for (const [portId, value] of Object.entries(inputs)) {
        if (value !== undefined) outputs[portId] = value;
      }
      return outputs;
    },

    [NodeType.Subworkflow]: async ({ node, inputs, ctx }) => {
      if (!ctx.runSubworkflow) {
        throw new Error('Nested workflows are not supported in this execution host');
      }
      const versionId = String(node.params.workflowVersionId ?? '');
      if (!versionId) throw new Error('Nested workflow node has no published version reference');
      const definedInputs: Record<string, PortValue> = {};
      for (const [key, value] of Object.entries(inputs)) {
        if (value !== undefined) definedInputs[key] = value;
      }
      return ctx.runSubworkflow(versionId, definedInputs);
    },
  };
}
