import type { WorkflowDocument } from '@templit/schema';
import { NodeType } from '@templit/schema';

export class WorkflowCycleError extends Error {
  nodeIds: string[];

  constructor(nodeIds: string[]) {
    super(`Workflow contains a cycle involving: ${nodeIds.join(', ')}`);
    this.name = 'WorkflowCycleError';
    this.nodeIds = nodeIds;
  }
}

/** Kahn's algorithm. Returns node ids in dependency order; throws on cycles. */
export function topologicalOrder(doc: WorkflowDocument): string[] {
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const node of doc.nodes) {
    inDegree.set(node.id, 0);
    dependents.set(node.id, []);
  }

  for (const edge of doc.edges) {
    if (!inDegree.has(edge.source) || !inDegree.has(edge.target)) continue;
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    dependents.get(edge.source)!.push(edge.target);
  }

  const queue = doc.nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id);
  const order: string[] = [];

  while (queue.length > 0) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of dependents.get(id) ?? []) {
      const remaining = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  if (order.length !== doc.nodes.length) {
    const remaining = doc.nodes.map((n) => n.id).filter((id) => !order.includes(id));
    throw new WorkflowCycleError(remaining);
  }

  return order;
}

/** All nodes upstream of (feeding into) the given set, excluding the set itself. */
export function upstreamClosure(doc: WorkflowDocument, ids: readonly string[]): Set<string> {
  const incoming = new Map<string, string[]>();
  for (const edge of doc.edges) {
    const list = incoming.get(edge.target) ?? [];
    list.push(edge.source);
    incoming.set(edge.target, list);
  }

  const result = new Set<string>();
  const stack = [...ids];
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const src of incoming.get(id) ?? []) {
      if (!result.has(src)) {
        result.add(src);
        stack.push(src);
      }
    }
  }
  for (const id of ids) result.delete(id);
  return result;
}

const EXECUTABLE_NODE_TYPES = new Set<string>([
  NodeType.Assistant,
  NodeType.ImageGenerator,
  NodeType.VideoGenerator,
  NodeType.Subworkflow,
  NodeType.WorkflowOutput,
  NodeType.WorkflowOutputs,
]);

/**
 * Nodes that should run for a full-workflow execution: executable sinks plus
 * everything upstream of them. Disconnected nodes on the canvas are excluded.
 */
export function computeFullWorkflowRunSet(doc: WorkflowDocument): Set<string> {
  const allIds = new Set(doc.nodes.map((n) => n.id));
  const sinks = doc.nodes.filter((n) => EXECUTABLE_NODE_TYPES.has(n.type)).map((n) => n.id);
  if (sinks.length === 0) return allIds;
  const upstream = upstreamClosure(doc, sinks);
  return new Set([...sinks, ...upstream].filter((id) => allIds.has(id)));
}

/** Selected targets plus every upstream dependency they need to run. */
export function expandRunTargets(doc: WorkflowDocument, targets: readonly string[]): Set<string> {
  const allIds = new Set(doc.nodes.map((n) => n.id));
  const seeds = targets.filter((id) => allIds.has(id));
  if (seeds.length === 0) return new Set<string>();
  const upstream = upstreamClosure(doc, seeds);
  return new Set([...seeds, ...upstream]);
}
