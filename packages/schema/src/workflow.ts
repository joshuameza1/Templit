import { z } from 'zod';
import { isPortTypeId, type PortTypeId } from './ports';
import {
  hubBindingsToParams,
  isWorkflowInputsHub,
  isWorkflowOutputsHub,
  nextWorkflowHubPortId,
  readWorkflowHubBindings,
  WORKFLOW_HUB_DROP_PORT,
  orderHubBindings,
  type WorkflowHubBinding,
  type WorkflowHubTarget,
} from './workflowHub';
import { getPortsForNode, NodeType } from './builtins';

/** A node placed on the canvas. `params` shape depends on the node type. */
export interface NodeInstance {
  id: string;
  type: string;
  position: { x: number; y: number };
  params: Record<string, unknown>;
}

/** A typed connection between two ports. */
export interface EdgeInstance {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

/** The portable workflow contract shared by web, worker, and (later) NLE plugins. */
export interface WorkflowDocument {
  schemaVersion: 1;
  nodes: NodeInstance[];
  edges: EdgeInstance[];
}

/** A published workflow's external contract (what nested nodes / the FCP plugin see). */
export interface WorkflowPort {
  name: string;
  type: PortTypeId;
  required: boolean;
}

export interface WorkflowInterface {
  inputs: WorkflowPort[];
  outputs: WorkflowPort[];
}

export const EMPTY_WORKFLOW: WorkflowDocument = { schemaVersion: 1, nodes: [], edges: [] };

// ── Zod schemas ─────────────────────────────────────────────────────

const portTypeIdSchema = z.string().refine(isPortTypeId, { message: 'Unknown port type' });

const nodeInstanceSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  position: z.object({ x: z.number(), y: z.number() }),
  params: z.record(z.unknown()).default({}),
});

const edgeInstanceSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  sourcePort: z.string().min(1),
  target: z.string().min(1),
  targetPort: z.string().min(1),
});

export const workflowDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  nodes: z.array(nodeInstanceSchema),
  edges: z.array(edgeInstanceSchema),
});

export const workflowPortSchema = z.object({
  name: z.string().min(1),
  type: portTypeIdSchema,
  required: z.boolean(),
});

export const workflowInterfaceSchema = z.object({
  inputs: z.array(workflowPortSchema),
  outputs: z.array(workflowPortSchema),
});

export function parseWorkflowDocument(json: unknown): WorkflowDocument {
  return workflowDocumentSchema.parse(json) as WorkflowDocument;
}

export function workflowInputsHubBindings(
  node: NodeInstance,
  doc: WorkflowDocument,
): WorkflowHubBinding[] {
  const stored = readWorkflowHubBindings(node.params);
  const byPort = new Map(stored.map((b) => [b.portId, { ...b, targets: [...(b.targets ?? [])] }]));
  for (const edge of doc.edges) {
    if (edge.source !== node.id || edge.sourcePort === WORKFLOW_HUB_DROP_PORT) continue;
    const existing = byPort.get(edge.sourcePort) ?? {
      portId: edge.sourcePort,
      name: '',
      type: 'string' as PortTypeId,
      required: true,
      targets: [],
    };
    const target = doc.nodes.find((n) => n.id === edge.target);
    const targetPort = target
      ? getPortsForNode(target).inputs.find((p) => p.id === edge.targetPort)
      : undefined;
    const targets: WorkflowHubTarget[] = [...(existing.targets ?? [])];
    if (!targets.some((t) => t.nodeId === edge.target && t.portId === edge.targetPort)) {
      targets.push({ nodeId: edge.target, portId: edge.targetPort });
    }
    const isNewBinding = !stored.some((b) => b.portId === edge.sourcePort);
    byPort.set(edge.sourcePort, {
      ...existing,
      type: isNewBinding ? (targetPort?.type ?? existing.type) : existing.type,
      name: existing.name,
      targets,
    });
  }
  return orderHubBindings(stored, [...byPort.values()].filter((b) => (b.targets?.length ?? 0) > 0 || b.name.trim()));
}

export function workflowOutputsHubBindings(
  node: NodeInstance,
  doc: WorkflowDocument,
): WorkflowHubBinding[] {
  const stored = readWorkflowHubBindings(node.params);
  const byPort = new Map(stored.map((b) => [b.portId, { ...b }]));
  for (const edge of doc.edges) {
    if (edge.target !== node.id || edge.targetPort === WORKFLOW_HUB_DROP_PORT) continue;
    const existing = byPort.get(edge.targetPort) ?? {
      portId: edge.targetPort,
      name: '',
      type: 'string' as PortTypeId,
      required: true,
    };
    const source = doc.nodes.find((n) => n.id === edge.source);
    const sourcePort = source
      ? getPortsForNode(source).outputs.find((p) => p.id === edge.sourcePort)
      : undefined;
    const isNewBinding = !stored.some((b) => b.portId === edge.targetPort);
    byPort.set(edge.targetPort, {
      ...existing,
      type: isNewBinding ? (sourcePort?.type ?? existing.type) : existing.type,
      name: existing.name,
      boundNodeId: edge.source,
      boundPortId: edge.sourcePort,
    });
  }
  return orderHubBindings(stored, [...byPort.values()].filter((b) => b.boundNodeId || b.name.trim()));
}

function deriveHubWorkflowPorts(doc: WorkflowDocument): {
  inputs: WorkflowPort[];
  outputs: WorkflowPort[];
} {
  const inputs: WorkflowPort[] = [];
  const outputs: WorkflowPort[] = [];

  for (const node of doc.nodes) {
    if (isWorkflowInputsHub(node.type)) {
      for (const binding of workflowInputsHubBindings(node, doc)) {
        if ((binding.targets?.length ?? 0) === 0) continue;
        const name = binding.name.trim();
        if (!name) continue;
        inputs.push({ name, type: binding.type, required: binding.required });
      }
    }
    if (isWorkflowOutputsHub(node.type)) {
      for (const binding of workflowOutputsHubBindings(node, doc)) {
        if (!binding.boundNodeId) continue;
        const name = binding.name.trim();
        if (!name) continue;
        outputs.push({ name, type: binding.type, required: binding.required });
      }
    }
  }

  return { inputs, outputs };
}

export {
  hubBindingsToParams,
  nextWorkflowHubPortId,
  WORKFLOW_HUB_DROP_PORT,
};

/**
 * Derive the published interface from a document's workflow-input / workflow-output
 * nodes. Throws on missing or duplicate port names.
 */
export function deriveWorkflowInterface(doc: WorkflowDocument): WorkflowInterface {
  const inputs: WorkflowPort[] = [];
  const outputs: WorkflowPort[] = [];

  const hub = deriveHubWorkflowPorts(doc);
  inputs.push(...hub.inputs);
  outputs.push(...hub.outputs);

  for (const node of doc.nodes) {
    if (node.type !== 'workflow-input' && node.type !== 'workflow-output') continue;

    const name = typeof node.params.name === 'string' ? node.params.name.trim() : '';
    const type = typeof node.params.type === 'string' ? node.params.type : 'string';
    if (!name) {
      throw new Error(`Workflow ${node.type === 'workflow-input' ? 'input' : 'output'} node "${node.id}" has no name`);
    }
    if (!isPortTypeId(type)) {
      throw new Error(`Workflow port "${name}" has unknown type "${type}"`);
    }

    if (node.type === 'workflow-input') {
      if (inputs.some((p) => p.name === name)) throw new Error(`Duplicate workflow input name "${name}"`);
      inputs.push({ name, type, required: node.params.required !== false });
    } else {
      if (outputs.some((p) => p.name === name)) throw new Error(`Duplicate workflow output name "${name}"`);
      outputs.push({ name, type, required: node.params.required !== false });
    }
  }

  return { inputs, outputs };
}

export interface WorkflowIOBinding {
  ioNodeId: string;
  kind: 'input' | 'output';
  name: string;
  type: PortTypeId;
  required: boolean;
  boundNodeId?: string;
  boundPortId?: string;
}

/** Read workflow I/O nodes and their wired graph ports from a document. */
export function listWorkflowBindings(doc: WorkflowDocument): WorkflowIOBinding[] {
  const bindings: WorkflowIOBinding[] = [];

  for (const node of doc.nodes) {
    if (isWorkflowInputsHub(node.type)) {
      for (const b of workflowInputsHubBindings(node, doc)) {
        const firstTarget = b.targets?.[0];
        bindings.push({
          ioNodeId: node.id,
          kind: 'input',
          name: b.name,
          type: b.type,
          required: b.required,
          boundNodeId: firstTarget?.nodeId,
          boundPortId: firstTarget?.portId,
        });
      }
      continue;
    }
    if (isWorkflowOutputsHub(node.type)) {
      for (const b of workflowOutputsHubBindings(node, doc)) {
        bindings.push({
          ioNodeId: node.id,
          kind: 'output',
          name: b.name,
          type: b.type,
          required: b.required,
          boundNodeId: b.boundNodeId,
          boundPortId: b.boundPortId,
        });
      }
      continue;
    }

    if (node.type !== 'workflow-input' && node.type !== 'workflow-output') continue;

    const name = typeof node.params.name === 'string' ? node.params.name.trim() : '';
    const type = (typeof node.params.type === 'string' ? node.params.type : 'string') as PortTypeId;
    const required = node.params.required !== false;

    if (node.type === 'workflow-input') {
      const edge = doc.edges.find((e) => e.source === node.id && e.sourcePort === 'value');
      bindings.push({
        ioNodeId: node.id,
        kind: 'input',
        name,
        type,
        required,
        boundNodeId: edge?.target,
        boundPortId: edge?.targetPort,
      });
    } else {
      const edge = doc.edges.find((e) => e.target === node.id && e.targetPort === 'value');
      bindings.push({
        ioNodeId: node.id,
        kind: 'output',
        name,
        type,
        required,
        boundNodeId: edge?.source,
        boundPortId: edge?.sourcePort,
      });
    }
  }

  return bindings;
}

export interface WorkflowPublishIssue {
  code: string;
  message: string;
  ioNodeId?: string;
}

/** Validate that a workflow document is ready to publish. */
export function validateWorkflowForPublish(doc: WorkflowDocument): WorkflowPublishIssue[] {
  const issues: WorkflowPublishIssue[] = [];
  const bindings = listWorkflowBindings(doc);
  const inputs = bindings.filter((b) => b.kind === 'input');
  const outputs = bindings.filter((b) => b.kind === 'output');

  if (inputs.length === 0) {
    issues.push({
      code: 'no-inputs',
      message: 'Add at least one workflow input before publishing',
    });
  }
  if (outputs.length === 0) {
    issues.push({
      code: 'no-outputs',
      message: 'Add at least one workflow output before publishing',
    });
  }

  const inputNames = new Set<string>();
  const outputNames = new Set<string>();

  for (const binding of bindings) {
    if (!binding.name) {
      issues.push({
        code: 'missing-name',
        message: `Workflow ${binding.kind} is missing a name`,
        ioNodeId: binding.ioNodeId,
      });
      continue;
    }

    const names = binding.kind === 'input' ? inputNames : outputNames;
    if (names.has(binding.name)) {
      issues.push({
        code: 'duplicate-name',
        message: `Duplicate workflow ${binding.kind} name "${binding.name}"`,
        ioNodeId: binding.ioNodeId,
      });
    }
    names.add(binding.name);

    if (!binding.boundNodeId || !binding.boundPortId) {
      issues.push({
        code: 'unwired',
        message: `Workflow ${binding.kind} "${binding.name || binding.ioNodeId}" is not connected to a node on the canvas`,
        ioNodeId: binding.ioNodeId,
      });
    }
  }

  return issues;
}

/** Align hub bindings and expandable image inputs with wired edges before publish/run. */
export function normalizeWorkflowDocument(doc: WorkflowDocument): WorkflowDocument {
  const edges = doc.edges.filter(
    (e) => e.sourcePort !== WORKFLOW_HUB_DROP_PORT && e.targetPort !== WORKFLOW_HUB_DROP_PORT,
  );

  const nodesAfterImageInputs = doc.nodes.map((node) => {
    if (node.type !== NodeType.ImageGenerator && node.type !== NodeType.Assistant) {
      return node;
    }

    let maxImage = Math.max(0, Number(node.params.imageInputs) || 0);
    for (const edge of edges) {
      if (edge.target !== node.id) continue;
      const match = /^image_(\d+)$/.exec(edge.targetPort);
      if (match) maxImage = Math.max(maxImage, Number(match[1]));
    }
    if (maxImage <= (Number(node.params.imageInputs) || 0)) return node;
    return { ...node, params: { ...node.params, imageInputs: maxImage } };
  });

  const workingDoc: WorkflowDocument = { ...doc, nodes: nodesAfterImageInputs, edges };

  const nodes = nodesAfterImageInputs.map((node) => {
    if (!isWorkflowInputsHub(node.type) && !isWorkflowOutputsHub(node.type)) {
      return node;
    }

    const merged = isWorkflowInputsHub(node.type)
      ? workflowInputsHubBindings(node, workingDoc)
      : workflowOutputsHubBindings(node, workingDoc);
    const stored = readWorkflowHubBindings(node.params);
    const kept = merged.filter((b) => {
      if (isWorkflowInputsHub(node.type)) {
        return (b.targets?.length ?? 0) > 0 || b.name.trim().length > 0;
      }
      return Boolean(b.boundNodeId) || b.name.trim().length > 0;
    });
    return {
      ...node,
      params: { ...node.params, ...hubBindingsToParams(orderHubBindings(stored, kept)) },
    };
  });

  return { ...doc, nodes, edges };
}
