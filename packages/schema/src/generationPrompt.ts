import { NodeType } from './builtins';
import type { WorkflowDocument } from './workflow';

/** Resolve the prompt wired into a generator from a static Text node. */
export function resolveGeneratorPromptFromDocument(
  doc: WorkflowDocument,
  nodeId: string,
): string | undefined {
  const edge = doc.edges.find((e) => e.target === nodeId && e.targetPort === 'prompt');
  if (!edge) return undefined;

  const source = doc.nodes.find((n) => n.id === edge.source);
  if (!source) return undefined;

  if (source.type === NodeType.Text) {
    const value = typeof source.params.value === 'string' ? source.params.value.trim() : '';
    return value || undefined;
  }

  return undefined;
}
