import { NodeType } from './builtins';
import type { NodeInstance } from './workflow';

export const NODE_DISPLAY_NAME_PARAM = 'displayName';

const TYPE_PREFIX: Record<string, string> = {
  [NodeType.ImageGenerator]: 'Image Generator',
  [NodeType.MediaImage]: 'Image',
  [NodeType.MediaVideo]: 'Video',
  [NodeType.MediaAudio]: 'Audio',
  [NodeType.Text]: 'Text',
  [NodeType.VideoGenerator]: 'Video Generator',
  [NodeType.Assistant]: 'Assistant',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function typePrefix(type: string): string {
  return TYPE_PREFIX[type] ?? type;
}

function ordinalAmongType(nodes: NodeInstance[], nodeId: string, type: string): number {
  const same = nodes.filter((n) => n.type === type).sort((a, b) => a.id.localeCompare(b.id));
  const idx = same.findIndex((n) => n.id === nodeId);
  return idx >= 0 ? idx + 1 : 1;
}

function legacyDefaultName(node: NodeInstance, allNodes: NodeInstance[]): string {
  switch (node.type) {
    case NodeType.ImageGenerator:
      return `Image Generator #${ordinalAmongType(allNodes, node.id, NodeType.ImageGenerator)}`;
    case NodeType.Text:
      return `Text #${ordinalAmongType(allNodes, node.id, NodeType.Text)}`;
    case NodeType.VideoGenerator:
      return `Video Generator #${ordinalAmongType(allNodes, node.id, NodeType.VideoGenerator)}`;
    case NodeType.Assistant:
      return `Assistant #${ordinalAmongType(allNodes, node.id, NodeType.Assistant)}`;
    case NodeType.MediaImage:
      return `Image #${ordinalAmongType(allNodes, node.id, NodeType.MediaImage)}`;
    case NodeType.MediaVideo:
      return `Video #${ordinalAmongType(allNodes, node.id, NodeType.MediaVideo)}`;
    case NodeType.MediaAudio:
      return `Audio #${ordinalAmongType(allNodes, node.id, NodeType.MediaAudio)}`;
    default:
      return node.type;
  }
}

function parseSuffixNumber(name: string, prefix: string): number | null {
  const match = new RegExp(`^${escapeRegExp(prefix)} #(\\d+)$`).exec(name.trim());
  return match ? Number.parseInt(match[1], 10) : null;
}

export function readStoredNodeDisplayName(node: NodeInstance): string | null {
  const raw = node.params[NODE_DISPLAY_NAME_PARAM];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Canvas-facing label for a node (used in @ mentions and port tooltips). */
export function getNodeDisplayName(node: NodeInstance, allNodes: NodeInstance[]): string {
  return readStoredNodeDisplayName(node) ?? legacyDefaultName(node, allNodes);
}

/**
 * Pick the next default name for a new node (`Image Generator #3`, etc.).
 * Uses the highest existing `#N` suffix — deleting #2 does not renumber #3.
 */
export function allocateNodeDisplayName(type: string, allNodes: NodeInstance[]): string {
  const prefix = typePrefix(type);
  let max = 0;

  for (const node of allNodes) {
    if (node.type !== type) continue;
    const name = getNodeDisplayName(node, allNodes);
    const num = parseSuffixNumber(name, prefix);
    if (num !== null) max = Math.max(max, num);
  }

  return `${prefix} #${max + 1}`;
}

export function isRenamableNodeType(type: string): boolean {
  return type in TYPE_PREFIX;
}

export function sanitizeNodeDisplayNameInput(raw: string): string {
  return raw.replace(/@/g, '').replace(/\s+/g, ' ').trim();
}
