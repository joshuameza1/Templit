import { getPortsForNode, NodeType, parsePortType, type NodeInstance, type PortSpec } from '@templit/schema';

/** Mirrors NodeCard layout — keep in sync with NodeCard.tsx */
export const PORT_GAP = 6;
export const PORT_LABEL_HANDLE_GAP = 8;
export const PORT_ROW_HEIGHT = 24;
export const PORT_ROW_GAP = 4;
export const PORT_SECTION_PADDING_TOP = 6;
export const HEADER_HEIGHT = 40;
export const HEADER_HEIGHT_WITH_SUBTITLE = 56;

/** Indexed line-item rows (Split Text / Split Array) — keep in sync with TextUtilityNodes. */
export const INDEXED_BODY_PADDING_Y = 10;
export const INDEXED_ROWS_MARGIN_TOP = 8;
export const INDEXED_ROW_HEIGHT = 24;
export const INDEXED_ROW_GAP = 4;

export function indexedRowPitch(): number {
  return INDEXED_ROW_HEIGHT + INDEXED_ROW_GAP;
}

export function indexedRowsBlockHeight(count: number): number {
  if (count <= 0) return 0;
  return count * INDEXED_ROW_HEIGHT + (count - 1) * INDEXED_ROW_GAP;
}

export function indexedFirstRowCenterY(headerHeight: number): number {
  return headerHeight + INDEXED_BODY_PADDING_Y + INDEXED_ROWS_MARGIN_TOP + INDEXED_ROW_HEIGHT / 2;
}

export function indexedRowCenterY(headerHeight: number, index: number): number {
  return indexedFirstRowCenterY(headerHeight) + index * indexedRowPitch();
}

/** Title row above media cards — keep in sync with NodeCard `pt-7`. */
export const MEDIA_TITLE_OFFSET = 28;

/** Bottom inset for media-node port columns — larger than header port padding for visual balance. */
export const MEDIA_PORT_BOTTOM_INSET = 27;

export function portBlockHeight(count: number): number {
  if (count <= 0) return 0;
  return count * PORT_ROW_HEIGHT + (count - 1) * PORT_ROW_GAP;
}

/** Card-origin Y for the top of a bottom-aligned port column on media nodes. */
export function mediaPortColumnTop(portCount: number, mediaCardHeight: number): number {
  return (
    MEDIA_TITLE_OFFSET +
    mediaCardHeight -
    portBlockHeight(portCount) -
    MEDIA_PORT_BOTTOM_INSET
  );
}

export function mediaPortCenterY(
  portCount: number,
  mediaCardHeight: number,
  index: number,
): number {
  return mediaPortColumnTop(portCount, mediaCardHeight) + index * portRowPitch() + PORT_ROW_HEIGHT / 2;
}
const HANDLE_SIZE = 11;
const HANDLE_RADIUS = HANDLE_SIZE / 2;
/** Approximate monospace 11px glyph width for layout math. */
const PORT_LABEL_CHAR_WIDTH = 6.6;

export const NODE_WIDTH: Record<string, number> = {
  [NodeType.Text]: 336,
  [NodeType.Assistant]: 336,
  [NodeType.CombineText]: 336,
  [NodeType.SplitText]: 336,
  [NodeType.MakeArray]: 336,
  [NodeType.SplitArray]: 336,
  [NodeType.Router]: 336,
  [NodeType.WorkflowInput]: 336,
  [NodeType.WorkflowOutput]: 336,
  [NodeType.Subworkflow]: 336,
  [NodeType.ImageGenerator]: 336,
  [NodeType.VideoGenerator]: 336,
  [NodeType.MediaImage]: 336,
  [NodeType.MediaVideo]: 336,
  [NodeType.MediaAudio]: 336,
};

function portLabelText(spec: PortSpec): string {
  const isArray = parsePortType(spec.type).isArray;
  const label = isArray ? `[${spec.label}]` : spec.label;
  return `${label}${spec.required ? '*' : ''}`;
}

function labelColumnWidth(ports: PortSpec[]): number {
  if (ports.length === 0) return 0;
  const maxChars = Math.max(...ports.map((p) => portLabelText(p).length));
  return maxChars * PORT_LABEL_CHAR_WIDTH;
}

export function inputPortBlockWidth(node: NodeInstance): number {
  if (node.type === NodeType.Router) return HANDLE_SIZE;
  const { inputs } = getPortsForNode(node);
  if (inputs.length === 0) return 0;
  return labelColumnWidth(inputs) + PORT_LABEL_HANDLE_GAP + HANDLE_SIZE;
}

export function outputPortBlockWidth(node: NodeInstance): number {
  if (node.type === NodeType.Router) return HANDLE_SIZE;
  const { outputs } = getPortsForNode(node);
  if (outputs.length === 0) return 0;
  return HANDLE_SIZE + PORT_LABEL_HANDLE_GAP + labelColumnWidth(outputs);
}

export function nodeCardWidth(type: string): number {
  return NODE_WIDTH[type] ?? 280;
}

/** Media card body height (square for image/video generators). */
export function mediaCardBodyHeight(type: string): number {
  return nodeCardWidth(type);
}

const TYPES_WITH_SUBTITLE = new Set<string>([NodeType.Assistant, NodeType.Subworkflow]);

export function nodeHeaderHeight(type: string, hasSubtitle = false): number {
  if (hasSubtitle || TYPES_WITH_SUBTITLE.has(type)) {
    return HEADER_HEIGHT_WITH_SUBTITLE;
  }
  return HEADER_HEIGHT;
}

function portRowPitch(): number {
  return PORT_ROW_HEIGHT + PORT_ROW_GAP;
}

/** Card-origin layout — input handle sits just left of the card across PORT_GAP. */
function inputHandleX(_node: NodeInstance): number {
  return -(PORT_GAP + HANDLE_RADIUS);
}

/** Card-origin layout — output handle sits just right of the card across PORT_GAP. */
function outputHandleX(node: NodeInstance): number {
  return nodeCardWidth(node.type) + PORT_GAP + HANDLE_RADIUS;
}

/** Vertical center of header-only port handles (Router) — keep in sync with NodeCard. */
export function headerOnlyPortCenterY(headerHeight: number): number {
  return headerHeight / 2;
}

function handleY(node: NodeInstance, index: number, hasSubtitle = false): number {
  const header = nodeHeaderHeight(node.type, hasSubtitle);
  return header + PORT_SECTION_PADDING_TOP + index * portRowPitch() + PORT_ROW_HEIGHT / 2;
}

const MEDIA_PORT_LAYOUT_TYPES = new Set<string>([
  NodeType.ImageGenerator,
  NodeType.VideoGenerator,
  NodeType.Text,
  NodeType.Assistant,
  NodeType.CombineText,
  NodeType.SplitText,
  NodeType.MakeArray,
  NodeType.SplitArray,
  NodeType.Router,
  NodeType.WorkflowInput,
  NodeType.WorkflowOutput,
  NodeType.Subworkflow,
  NodeType.MediaImage,
  NodeType.MediaVideo,
  NodeType.MediaAudio,
]);

/** Flow-space offset from node top-left to handle center. */
export function getHandleOffset(
  node: NodeInstance,
  handleKind: 'source' | 'target',
  handleId: string,
  hasSubtitle = false,
): { x: number; y: number } {
  const ports = getPortsForNode(node);

  if (MEDIA_PORT_LAYOUT_TYPES.has(node.type)) {
    const cardHeight = mediaCardBodyHeight(node.type);
    if (handleKind === 'target') {
      const index = Math.max(0, ports.inputs.findIndex((p) => p.id === handleId));
      return {
        x: inputHandleX(node),
        y: mediaPortCenterY(ports.inputs.length, cardHeight, index),
      };
    }
    const index = Math.max(0, ports.outputs.findIndex((p) => p.id === handleId));
    return {
      x: outputHandleX(node),
      y: mediaPortCenterY(ports.outputs.length, cardHeight, index),
    };
  }

  if (handleKind === 'target') {
    const index = Math.max(0, ports.inputs.findIndex((p) => p.id === handleId));
    return { x: inputHandleX(node), y: handleY(node, index, hasSubtitle) };
  }

  const index = Math.max(0, ports.outputs.findIndex((p) => p.id === handleId));
  return { x: outputHandleX(node), y: handleY(node, index, hasSubtitle) };
}

/** Node top-left so `handleId` sits at `flowPoint`. */
export function nodePositionForHandleAt(
  node: NodeInstance,
  handleKind: 'source' | 'target',
  handleId: string,
  flowPoint: { x: number; y: number },
  hasSubtitle = false,
): { x: number; y: number } {
  const offset = getHandleOffset(node, handleKind, handleId, hasSubtitle);
  return { x: flowPoint.x - offset.x, y: flowPoint.y - offset.y };
}
