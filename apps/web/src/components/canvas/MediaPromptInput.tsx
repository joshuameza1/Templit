'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@xyflow/react';
import { assetUrlFromPortValue, readAssetFromNodeOutput } from '@templit/engine';
import {
  extractHiggsfieldElementMentions,
  extractMentionNodeIds,
  getNodeDisplayName,
  higgsfieldElementToken,
  mentionToken,
  parsePromptSegments,
  readActiveGenerationOutput,
  readNodeAsset,
  type PromptSegment,
} from '@templit/schema';
import { NodeType } from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { docTypeOf, toNodeInstance } from '@/lib/flow/convert';
import { assetPreviewProps } from '@/lib/assets/preview';
import {
  loadCachedHfElements,
  mergeHfElements,
  rememberHfElement,
  rememberHfElements,
  type CachedHfElement,
} from '@/lib/higgsfieldElements';
import { useHiggsfieldElements } from '@/hooks/useHiggsfieldElements';
import { useCanvasApi } from './context';

export interface ConnectedReferenceNode {
  nodeId: string;
  displayName: string;
  previewUrl: string | null;
}

function resolveNodePreviewUrl(
  source: CanvasNode,
  handle: string,
  getLiveOutput: (nodeId: string, portId: string) => unknown,
  statuses: Record<string, { output?: Record<string, unknown> } | undefined>,
): string | null {
  const fromLive = assetUrlFromPortValue(
    getLiveOutput(source.id, handle) as Parameters<typeof assetUrlFromPortValue>[0],
  );
  if (fromLive) return fromLive;

  const statusOut = statuses[source.id]?.output;
  if (statusOut) {
    const fromStatus = readAssetFromNodeOutput(statusOut, handle);
    if (fromStatus) return fromStatus;
  }

  const params = source.data?.params;
  if (params && typeof params === 'object') {
    const history = readActiveGenerationOutput(params as Record<string, unknown>);
    if (history) {
      return readAssetFromNodeOutput(history, handle);
    }

    const docType = docTypeOf(source);
    if (docType === NodeType.MediaImage) {
      const asset = readNodeAsset(params as Record<string, unknown>, 'image');
      if (asset?.url) return asset.url;
    }
    if (docType === NodeType.MediaVideo) {
      const asset = readNodeAsset(params as Record<string, unknown>, 'video');
      if (asset?.url) return asset.url;
    }
    if (docType === NodeType.MediaAudio) {
      const asset = readNodeAsset(params as Record<string, unknown>, 'audio');
      if (asset?.url) return asset.url;
    }
  }

  return null;
}

const PROMPT_REFERENCE_SOURCE_TYPES: Record<'image' | 'video' | 'audio', readonly string[]> = {
  image: [NodeType.MediaImage, NodeType.ImageGenerator],
  video: [NodeType.MediaVideo, NodeType.VideoGenerator],
  audio: [NodeType.MediaAudio],
};

function consumerSupportsMediaKind(
  consumerType: string | null,
  kind: 'image' | 'video' | 'audio',
): boolean {
  if (!consumerType) return false;
  if (consumerType === NodeType.ImageGenerator) return kind === 'image';
  if (consumerType === NodeType.VideoGenerator) return true;
  return false;
}

function isPromptReferenceTargetHandle(handle: string | null | undefined): boolean {
  return !!handle && /^(image|video|audio)_/.test(handle);
}

/** Canvas media nodes available for @mentions on image/video generators. */
export function useConnectedReferenceNodes(
  consumerNodeId: string | null,
  promptValue = '',
): ConnectedReferenceNode[] {
  const edges = useStore((s) => s.edges);
  const nodes = useStore((s) => s.nodes);
  const { getLiveOutput, statuses } = useCanvasApi();

  return useMemo(() => {
    if (!consumerNodeId) return [];

    const consumerNode = nodes.find((n) => n.id === consumerNodeId) as CanvasNode | undefined;
    const consumerType = consumerNode ? docTypeOf(consumerNode) : null;

    const refEdges = edges.filter(
      (e) => e.target === consumerNodeId && isPromptReferenceTargetHandle(e.targetHandle),
    );
    const instances = nodes.map((n) => toNodeInstance(n as CanvasNode));

    const seen = new Set<string>();
    const out: ConnectedReferenceNode[] = [];

    const pushNode = (source: CanvasNode, handle = 'image') => {
      if (seen.has(source.id)) return;
      seen.add(source.id);

      const previewUrl = resolveNodePreviewUrl(source, handle, getLiveOutput, statuses);
      out.push({
        nodeId: source.id,
        displayName: getNodeDisplayName(toNodeInstance(source), instances),
        previewUrl,
      });
    };

    for (const edge of refEdges) {
      const source = nodes.find((n) => n.id === edge.source) as CanvasNode | undefined;
      if (!source) continue;
      pushNode(source, edge.sourceHandle ?? 'image');
    }

    for (const nodeId of extractMentionNodeIds(promptValue)) {
      const source = nodes.find((n) => n.id === nodeId) as CanvasNode | undefined;
      if (source) pushNode(source);
    }

    for (const kind of ['image', 'video', 'audio'] as const) {
      if (!consumerSupportsMediaKind(consumerType, kind)) continue;
      for (const node of nodes) {
        const canvasNode = node as CanvasNode;
        if (!PROMPT_REFERENCE_SOURCE_TYPES[kind].includes(docTypeOf(canvasNode))) continue;
        pushNode(canvasNode, kind);
      }
    }

    return out;
  }, [edges, nodes, consumerNodeId, getLiveOutput, statuses, promptValue]);
}

/** Downstream image/video generator receiving this node's text output on its prompt port. */
export function usePromptMediaConsumer(sourceNodeId: string): string | null {
  const edges = useStore((s) => s.edges);
  const nodes = useStore((s) => s.nodes);

  return useMemo(() => {
    for (const edge of edges) {
      if (edge.source !== sourceNodeId || edge.targetHandle !== 'prompt') continue;
      const sourceHandle = edge.sourceHandle;
      if (sourceHandle && sourceHandle !== 'text') continue;

      const target = nodes.find((n) => n.id === edge.target) as CanvasNode | undefined;
      if (!target) continue;
      const docType = docTypeOf(target);
      if (docType === NodeType.ImageGenerator || docType === NodeType.VideoGenerator) {
        return edge.target;
      }
    }
    return null;
  }, [edges, nodes, sourceNodeId]);
}

function stripGhostMentionTokens(stored: string, liveNodeIds: ReadonlySet<string>): string {
  return stored.replace(/@\[([^\]\s]+)\](?!\()/g, (full, nodeId: string) =>
    liveNodeIds.has(nodeId) ? full : '',
  );
}

function isEditorPill(el: HTMLElement): boolean {
  return el.hasAttribute('data-mention-id') || el.hasAttribute('data-hf-element-id');
}

function parseStoredSegments(stored: string): PromptSegment[] {
  return parsePromptSegments(stored);
}

function serializeEditor(root: HTMLElement): string {
  let out = '';
  for (const node of root.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const mentionId = el.getAttribute('data-mention-id');
      const hfElementId = el.getAttribute('data-hf-element-id');
      const hfElementLabel = el.getAttribute('data-hf-element-label');
      if (mentionId) {
        out += mentionToken(mentionId);
      } else if (hfElementId && hfElementLabel) {
        out += higgsfieldElementToken(hfElementLabel, hfElementId);
      } else if (el.tagName === 'BR') {
        out += '\n';
      } else {
        out += serializeEditor(el);
      }
    }
  }
  return out;
}

/** Each mention pill occupies one plain-text slot (matches serializeEditor token slots). */
const MENTION_PLAIN = '\uFFFC';

function buildPlainBefore(root: HTMLElement, stopNode: Node, stopOffset: number): string {
  let out = '';

  const walkContent = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (isEditorPill(el)) {
        out += MENTION_PLAIN;
      } else {
        for (const child of el.childNodes) walkContent(child);
      }
    }
  };

  const walk = (node: Node): boolean => {
    if (node === stopNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        out += (node.textContent ?? '').slice(0, stopOffset);
      } else if (node === root) {
        for (let i = 0; i < stopOffset; i++) {
          walkContent(root.childNodes[i]!);
        }
      }
      return true;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
      return false;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (isEditorPill(el)) {
        out += MENTION_PLAIN;
        return false;
      }
      for (const child of el.childNodes) {
        if (walk(child)) return true;
      }
    }
    return false;
  };

  for (const child of root.childNodes) {
    if (walk(child)) break;
  }
  return out;
}

function getPlainTextBeforeCaret(root: HTMLElement): string {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return '';
  const range = sel.getRangeAt(0);
  if (!range.collapsed || !root.contains(range.startContainer)) return '';
  return buildPlainBefore(root, range.startContainer, range.startOffset);
}

function plainBoundaryAt(root: HTMLElement, targetPlain: number): { node: Node; offset: number } | null {
  let plain = 0;

  const walk = (node: Node): { node: Node; offset: number } | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      for (let i = 0; i < text.length; i++) {
        if (plain === targetPlain) return { node, offset: i };
        plain++;
      }
      return null;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (isEditorPill(el)) {
        if (plain === targetPlain) {
          const parent = el.parentNode!;
          let index = 0;
          for (let i = 0; i < parent.childNodes.length; i++) {
            if (parent.childNodes[i] === el) {
              index = i;
              break;
            }
          }
          return { node: parent, offset: index };
        }
        plain++;
        return null;
      }
      for (const child of el.childNodes) {
        const found = walk(child);
        if (found) return found;
      }
    }
    return null;
  };

  for (const child of root.childNodes) {
    const found = walk(child);
    if (found) return found;
  }
  if (plain === targetPlain) return { node: root, offset: root.childNodes.length };
  return null;
}

/** Delete `@query` in the DOM and insert an HF element pill + trailing space at the caret. */
function insertHfElementAtCaret(root: HTMLElement, element: CachedHfElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const caret = sel.getRangeAt(0);
  if (!caret.collapsed || !root.contains(caret.startContainer)) return false;

  const plainBefore = buildPlainBefore(root, caret.startContainer, caret.startOffset);
  const hit = parseMentionQuery(plainBefore);
  if (!hit) return false;

  const startPos = plainBoundaryAt(root, hit.start);
  if (!startPos) return false;

  const deleteRange = document.createRange();
  deleteRange.setStart(startPos.node, startPos.offset);
  deleteRange.setEnd(caret.startContainer, caret.startOffset);
  deleteRange.deleteContents();
  deleteRange.collapse(true);

  const pill = createHfElementPill(element);
  const space = document.createTextNode(' ');
  deleteRange.insertNode(pill);
  pill.after(space);

  const after = document.createRange();
  after.setStartAfter(space);
  after.collapse(true);
  sel.removeAllRanges();
  sel.addRange(after);
  return true;
}

/** Delete `@query` in the DOM and insert a mention pill + trailing space at the caret. */
function insertMentionAtCaret(root: HTMLElement, ref: ConnectedReferenceNode): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const caret = sel.getRangeAt(0);
  if (!caret.collapsed || !root.contains(caret.startContainer)) return false;

  const plainBefore = buildPlainBefore(root, caret.startContainer, caret.startOffset);
  const hit = parseMentionQuery(plainBefore);
  if (!hit) return false;

  const startPos = plainBoundaryAt(root, hit.start);
  if (!startPos) return false;

  const deleteRange = document.createRange();
  deleteRange.setStart(startPos.node, startPos.offset);
  deleteRange.setEnd(caret.startContainer, caret.startOffset);
  deleteRange.deleteContents();
  deleteRange.collapse(true);

  const pill = createMentionPill(ref);
  const space = document.createTextNode(' ');
  deleteRange.insertNode(pill);
  pill.after(space);

  const after = document.createRange();
  after.setStartAfter(space);
  after.collapse(true);
  sel.removeAllRanges();
  sel.addRange(after);
  return true;
}

function parseMentionQuery(text: string): { start: number; filter: string } | null {
  const at = text.lastIndexOf('@');
  if (at < 0) return null;
  // Only trigger when @ is at the start or preceded by whitespace.
  if (at > 0 && !/[\s\n]/.test(text[at - 1]!)) return null;
  const query = text.slice(at + 1);
  if (/[\s\n]/.test(query)) return null;
  return { start: at, filter: query };
}

function setCaret(root: HTMLElement, offset: number): void {
  const sel = window.getSelection();
  if (!sel) return;

  let remaining = offset;
  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0;
      if (remaining <= len) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      }
      remaining -= len;
      return false;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (isEditorPill(el)) {
        const len = 1;
        if (remaining <= len) {
          const range = document.createRange();
          range.setStartAfter(el);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          return true;
        }
        remaining -= len;
        return false;
      }
      for (const child of el.childNodes) {
        if (walk(child)) return true;
      }
    }
    return false;
  };

  for (const child of root.childNodes) {
    if (walk(child)) return;
  }
  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

function createHfElementPill(element: CachedHfElement): HTMLSpanElement {
  const pill = document.createElement('span');
  pill.className = 'mention-pill-inline hf-element-pill-inline nodrag';
  pill.contentEditable = 'false';
  pill.setAttribute('data-hf-element-id', element.id);
  pill.setAttribute('data-hf-element-label', element.label);
  pill.title = `Higgsfield element: @${element.label}`;

  const preview = document.createElement('span');
  preview.className = 'mention-chip-preview hf-element-chip-preview';

  if (element.previewUrl) {
    const img = document.createElement('img');
    img.src = element.previewUrl;
    img.alt = '';
    preview.appendChild(img);
  } else {
    preview.textContent = element.label.slice(0, 1).toUpperCase() || 'E';
  }

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'mention-pill-hit-remove nodrag';
  remove.setAttribute('aria-label', `Remove @${element.label} element`);
  remove.textContent = '×';
  preview.appendChild(remove);

  const label = document.createElement('span');
  label.className = 'mention-chip-label';
  label.textContent = `@${element.label}`;

  pill.append(preview, label);
  return pill;
}

function createMentionPill(ref: ConnectedReferenceNode): HTMLSpanElement {
  const pill = document.createElement('span');
  pill.className = 'mention-pill-inline nodrag';
  pill.contentEditable = 'false';
  pill.setAttribute('data-mention-id', ref.nodeId);
  pill.title = `@${ref.displayName}`;

  const preview = document.createElement('span');
  preview.className = 'mention-chip-preview';

  if (ref.previewUrl) {
    const img = document.createElement('img');
    const props = assetPreviewProps(ref.previewUrl);
    img.src = props.src;
    img.referrerPolicy = props.referrerPolicy;
    img.alt = '';
    preview.appendChild(img);
  } else {
    preview.textContent = '·';
  }

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'mention-pill-hit-remove nodrag';
  remove.setAttribute('aria-label', `Remove @${ref.displayName} reference`);
  remove.textContent = '×';
  preview.appendChild(remove);

  const label = document.createElement('span');
  label.className = 'mention-chip-label';
  label.textContent = `@${ref.displayName}`;

  pill.append(preview, label);
  return pill;
}

function appendTextSegment(root: HTMLElement, text: string): void {
  if (!text) return;
  const span = document.createElement('span');
  span.className = 'mention-text-run';
  span.dir = 'ltr';
  span.textContent = text;
  root.appendChild(span);
}

function populateEditor(
  root: HTMLElement,
  stored: string,
  referenceByNodeId: Map<string, ConnectedReferenceNode>,
  hfElementsById: Map<string, CachedHfElement>,
): void {
  root.replaceChildren();
  if (!stored) return;

  for (const segment of parseStoredSegments(stored)) {
    if (segment.kind === 'text') {
      appendTextSegment(root, segment.text);
      continue;
    }
    if (segment.kind === 'hf-element') {
      const cached = hfElementsById.get(segment.elementId.toLowerCase());
      root.appendChild(
        createHfElementPill({
          id: segment.elementId,
          label: segment.label,
          previewUrl: cached?.previewUrl,
          category: cached?.category,
        }),
      );
      continue;
    }
    const ref = referenceByNodeId.get(segment.nodeId);
    if (ref) {
      root.appendChild(createMentionPill(ref));
    } else {
      root.appendChild(
        createMentionPill({
          nodeId: segment.nodeId,
          displayName: segment.nodeId,
          previewUrl: null,
        }),
      );
    }
  }
}

function getCaretPlainOffset(root: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return 0;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) return 0;
  return buildPlainBefore(root, range.startContainer, range.startOffset).length;
}

function repopulateEditorIfNeeded(
  root: HTMLElement,
  stored: string,
  referenceByNodeId: Map<string, ConnectedReferenceNode>,
  hfElementsById: Map<string, CachedHfElement>,
): void {
  if (!/@\[/.test(stored)) return;
  const caret = getCaretPlainOffset(root);
  populateEditor(root, stored, referenceByNodeId, hfElementsById);
  setCaret(root, caret);
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
}

type MediaPromptVariant = 'media' | 'card';

type MentionMenuItem =
  | { kind: 'header'; label: string }
  | { kind: 'canvas'; ref: ConnectedReferenceNode }
  | { kind: 'hf'; element: CachedHfElement };

interface MediaPromptInputProps {
  nodeId: string;
  /** When set, @mentions resolve against this node's wired image references (e.g. upstream Text → generator prompt). */
  referenceNodeId?: string;
  value: string;
  readOnly?: boolean;
  variant?: MediaPromptVariant;
  placeholder?: string;
  onChange: (value: string) => void;
}

const VARIANT_STYLES: Record<
  MediaPromptVariant,
  { readOnly: string; placeholder: string; editor: string }
> = {
  media: {
    readOnly: 'text-white/80',
    placeholder: 'text-white/45',
    editor:
      'min-h-[1.25rem] text-[11px] leading-snug text-white/90',
  },
  card: {
    readOnly: 'text-[13px] text-ink',
    placeholder: 'text-[13px] text-ink-dim',
    editor:
      'min-h-[88px] text-[13px] leading-relaxed text-ink',
  },
};

export function MediaPromptInput({
  nodeId,
  referenceNodeId,
  value,
  readOnly,
  variant = 'media',
  placeholder,
  onChange,
}: MediaPromptInputProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isFocusedRef = useRef(false);
  const pendingCaretRef = useRef<number | null>(null);

  const { focusNode, setHighlightedReference, connectPromptReference, disconnectPromptReference, registerPromptFlusher, workspaceId } =
    useCanvasApi();
  const { elements: workspaceHfElements } = useHiggsfieldElements(workspaceId);
  const canvasNodes = useStore((s) => s.nodes);

  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionFilter, setMentionFilter] = useState('');
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const [isEmpty, setIsEmpty] = useState(!value);

  const styles = VARIANT_STYLES[variant];
  const referenceConsumerId = referenceNodeId ?? nodeId;
  const referenceConsumerType = useMemo(() => {
    const consumer = canvasNodes.find((n) => n.id === referenceConsumerId) as
      | CanvasNode
      | undefined;
    return consumer ? docTypeOf(consumer) : null;
  }, [canvasNodes, referenceConsumerId]);
  const enableHiggsfieldElements = useMemo(() => {
    if (referenceConsumerType !== NodeType.ImageGenerator) return false;
    const consumer = canvasNodes.find((n) => n.id === referenceConsumerId) as
      | CanvasNode
      | undefined;
    const params = consumer?.data?.params;
    return (
      !!params &&
      typeof params === 'object' &&
      (params as Record<string, unknown>).modelSource === 'higgsfield'
    );
  }, [canvasNodes, referenceConsumerId, referenceConsumerType]);
  const syncMentionWires =
    referenceConsumerType === NodeType.ImageGenerator ||
    referenceConsumerType === NodeType.VideoGenerator;
  const prevMentionsRef = useRef<string[]>(extractMentionNodeIds(value));
  const references = useConnectedReferenceNodes(referenceConsumerId, value);
  const referenceByNodeId = useMemo(
    () => new Map(references.map((r) => [r.nodeId, r])),
    [references],
  );

  const [hfElements, setHfElements] = useState<CachedHfElement[]>(() => loadCachedHfElements());

  const hfElementsMerged = useMemo(
    () => mergeHfElements(workspaceHfElements, hfElements, extractHiggsfieldElementMentions(value)),
    [workspaceHfElements, hfElements, value],
  );

  const hfElementsById = useMemo(
    () => new Map(hfElementsMerged.map((e) => [e.id.toLowerCase(), e])),
    [hfElementsMerged],
  );

  useEffect(() => {
    const fromPrompt = extractHiggsfieldElementMentions(value);
    if (fromPrompt.length === 0) return;
    setHfElements(rememberHfElements(fromPrompt));
  }, [value]);

  const filteredCanvas = references.filter((r) => {
    const q = mentionFilter.toLowerCase();
    if (!q) return true;
    return r.displayName.toLowerCase().includes(q);
  });

  const filteredHf = enableHiggsfieldElements
    ? hfElementsMerged.filter((el) => {
        const q = mentionFilter.toLowerCase();
        if (!q) return true;
        return el.label.toLowerCase().includes(q) || el.id.toLowerCase().includes(q);
      })
    : [];

  const menuItems = useMemo((): MentionMenuItem[] => {
    const items: MentionMenuItem[] = [{ kind: 'header', label: 'Canvas' }];
    for (const ref of filteredCanvas) items.push({ kind: 'canvas', ref });
    if (enableHiggsfieldElements) {
      items.push({ kind: 'header', label: 'Higgsfield Elements' });
      for (const element of filteredHf) items.push({ kind: 'hf', element });
    }
    return items;
  }, [enableHiggsfieldElements, filteredCanvas, filteredHf]);

  const selectableMenuItems = useMemo(
    () => menuItems.filter((item): item is Exclude<MentionMenuItem, { kind: 'header' }> => item.kind !== 'header'),
    [menuItems],
  );

  const updateMenuPosition = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setMenuPos({
      top: rect.top,
      left: rect.left,
      width: Math.max(rect.width, 192),
    });
  }, []);

  const closeMention = useCallback(() => {
    setMentionOpen(false);
    setMentionFilter('');
    setMentionStart(null);
    setHighlightIndex(0);
    setMenuPos(null);
  }, []);

  const syncMentionFromSelection = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const hit = parseMentionQuery(getPlainTextBeforeCaret(editor));
    if (hit) {
      setMentionOpen(true);
      setMentionStart(hit.start);
      setMentionFilter(hit.filter);
      updateMenuPosition();
    } else {
      closeMention();
    }
  }, [closeMention, updateMenuPosition]);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    populateEditor(editor, value, referenceByNodeId, hfElementsById);
    setIsEmpty(!value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (isFocusedRef.current) return;
    const editor = editorRef.current;
    if (!editor) return;
    if (serializeEditor(editor) === value) return;
    populateEditor(editor, value, referenceByNodeId, hfElementsById);
    setIsEmpty(!value);
    if (pendingCaretRef.current !== null) {
      setCaret(editor, pendingCaretRef.current);
      pendingCaretRef.current = null;
    }
  }, [value, referenceByNodeId, hfElementsById]);

  useLayoutEffect(() => {
    if (pendingCaretRef.current === null) return;
    const editor = editorRef.current;
    if (!editor) return;
    setCaret(editor, pendingCaretRef.current);
    pendingCaretRef.current = null;
  });

  useLayoutEffect(() => {
    if (!mentionOpen) return;
    updateMenuPosition();
    const onReflow = () => updateMenuPosition();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [mentionOpen, value, updateMenuPosition]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [mentionFilter, mentionOpen]);

  useEffect(() => {
    if (!mentionOpen || !listRef.current) return;
    const active = listRef.current.querySelector('[data-mention-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, mentionOpen]);

  useEffect(() => () => setHighlightedReference(null), [setHighlightedReference]);

  useEffect(() => {
    prevMentionsRef.current = extractMentionNodeIds(value);
  }, [value]);

  const liveNodeIds = useMemo(() => new Set(canvasNodes.map((n) => n.id)), [canvasNodes]);

  const emitChange = useCallback(
    (stored: string) => {
      const cleaned = stripGhostMentionTokens(stored, liveNodeIds);
      const hfMentions = extractHiggsfieldElementMentions(cleaned);
      if (hfMentions.length > 0) {
        setHfElements(rememberHfElements(hfMentions));
      }
      if (syncMentionWires) {
        const nextMentions = extractMentionNodeIds(cleaned);
        const prev = prevMentionsRef.current;
        for (const id of nextMentions) {
          if (!prev.includes(id)) {
            connectPromptReference(referenceConsumerId, id);
          }
        }
        for (const id of prev) {
          if (!nextMentions.includes(id)) {
            disconnectPromptReference(referenceConsumerId, id);
          }
        }
        prevMentionsRef.current = nextMentions;
      }

      setIsEmpty(!cleaned);
      onChange(cleaned);
    },
    [
      connectPromptReference,
      disconnectPromptReference,
      liveNodeIds,
      onChange,
      referenceConsumerId,
      syncMentionWires,
    ],
  );

  useEffect(() => {
    if (readOnly) return;
    const flush = () => {
      const editor = editorRef.current;
      if (!editor) return;
      const stored = serializeEditor(editor);
      if (stored !== value) emitChange(stored);
    };
    return registerPromptFlusher(flush);
  }, [readOnly, registerPromptFlusher, value, emitChange]);

  useEffect(() => {
    const cleaned = stripGhostMentionTokens(value, liveNodeIds);
    if (cleaned !== value) onChange(cleaned);
  }, [value, liveNodeIds, onChange]);

  const handleInput = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    let stored = serializeEditor(editor);
    repopulateEditorIfNeeded(editor, stored, referenceByNodeId, hfElementsById);
    stored = serializeEditor(editor);
    emitChange(stored);
    syncMentionFromSelection();
  }, [emitChange, hfElementsById, referenceByNodeId, syncMentionFromSelection]);

  const insertMention = useCallback(
    (ref: ConnectedReferenceNode) => {
      if (readOnly || mentionStart === null) return;
      const editor = editorRef.current;
      if (!editor) return;
      if (!insertMentionAtCaret(editor, ref)) return;
      emitChange(serializeEditor(editor));
      closeMention();
      editor.focus();
    },
    [closeMention, emitChange, mentionStart, readOnly],
  );

  const insertHfElement = useCallback(
    (element: CachedHfElement) => {
      if (readOnly || mentionStart === null) return;
      const editor = editorRef.current;
      if (!editor) return;
      if (!insertHfElementAtCaret(editor, element)) return;
      setHfElements(rememberHfElement(element));
      emitChange(serializeEditor(editor));
      closeMention();
      editor.focus();
    },
    [closeMention, emitChange, mentionStart, readOnly],
  );

  const activateMenuItem = useCallback(
    (item: Exclude<MentionMenuItem, { kind: 'header' }>) => {
      if (item.kind === 'canvas') insertMention(item.ref);
      else insertHfElement(item.element);
    },
    [insertHfElement, insertMention],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === '@' || (e.key.length === 1 && !e.metaKey && !e.ctrlKey)) {
        requestAnimationFrame(() => syncMentionFromSelection());
      }

      if (!mentionOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (selectableMenuItems.length === 0) return;
        setHighlightIndex((i) => (i + 1) % selectableMenuItems.length);
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (selectableMenuItems.length === 0) return;
        setHighlightIndex((i) => (i - 1 + selectableMenuItems.length) % selectableMenuItems.length);
        return;
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (selectableMenuItems.length > 0) {
          e.preventDefault();
          activateMenuItem(selectableMenuItems[highlightIndex] ?? selectableMenuItems[0]!);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        closeMention();
      }
    },
    [activateMenuItem, closeMention, highlightIndex, mentionOpen, selectableMenuItems, syncMentionFromSelection],
  );

  const onEditorClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      const removeBtn = target.closest('.mention-pill-hit-remove');
      if (removeBtn) {
        e.preventDefault();
        e.stopPropagation();
        const pill = removeBtn.closest('[data-mention-id], [data-hf-element-id]');
        pill?.remove();
        const editor = editorRef.current;
        if (editor) emitChange(serializeEditor(editor));
        setHighlightedReference(null);
        return;
      }

      const pill = target.closest('[data-mention-id]') as HTMLElement | null;
      if (pill) {
        e.preventDefault();
        const refId = pill.getAttribute('data-mention-id');
        if (refId) focusNode(refId);
      }
    },
    [emitChange, focusNode, setHighlightedReference],
  );

  const onEditorMouseOver = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const pill = (e.target as HTMLElement).closest('[data-mention-id]') as HTMLElement | null;
      const refId = pill?.getAttribute('data-mention-id');
      if (refId) setHighlightedReference(refId, referenceConsumerId);
    },
    [referenceConsumerId, setHighlightedReference],
  );

  const onEditorMouseOut = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const related = e.relatedTarget as HTMLElement | null;
      if (related?.closest('[data-mention-id]')) return;
      setHighlightedReference(null);
    },
    [setHighlightedReference],
  );

  const mentionMenu =
    mentionOpen && menuPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={listRef}
            className="nodrag nowheel fixed z-[9999] max-h-48 overflow-y-auto rounded-lg border border-white/20 bg-[#1a1a1f]/95 py-1 shadow-lg backdrop-blur-sm"
            style={{
              left: menuPos.left,
              top: menuPos.top - 6,
              width: menuPos.width,
              transform: 'translateY(-100%)',
            }}
          >
            {selectableMenuItems.length === 0 ? (
              <p className="px-2.5 py-2 text-[11px] text-white/45">
                {enableHiggsfieldElements
                  ? 'No matches — paste @[Name](id) from Higgsfield Cinema Studio'
                  : references.length === 0
                    ? 'No reference media on the canvas yet'
                    : 'No matches'}
              </p>
            ) : (
              (() => {
                let selectableIndex = 0;
                return menuItems.map((item, index) => {
                  if (item.kind === 'header') {
                    return (
                      <p
                        key={`${item.label}-${index}`}
                        className={`px-2.5 pb-1 text-[9px] font-medium uppercase tracking-wide ${
                          item.label === 'Higgsfield Elements'
                            ? 'pt-1.5 text-violet-300/70'
                            : 'text-white/40'
                        }`}
                      >
                        {item.label}
                      </p>
                    );
                  }

                  const active = selectableIndex === highlightIndex;
                  const current = selectableIndex;
                  selectableIndex++;

                  if (item.kind === 'canvas') {
                    const ref = item.ref;
                    return (
                      <button
                        key={`canvas-${ref.nodeId}`}
                        type="button"
                        data-mention-active={active ? 'true' : undefined}
                        className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left ${
                          active ? 'bg-white/15' : 'hover:bg-white/10'
                        }`}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setHighlightIndex(current)}
                        onClick={() => insertMention(ref)}
                      >
                        <div className="h-7 w-7 shrink-0 overflow-hidden rounded bg-white/10">
                          {ref.previewUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              {...assetPreviewProps(ref.previewUrl)}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[9px] text-white/30">
                              ···
                            </div>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-white/90">{ref.displayName}</p>
                      </button>
                    );
                  }

                  const element = item.element;
                  return (
                    <button
                      key={`hf-${element.id}`}
                      type="button"
                      data-mention-active={active ? 'true' : undefined}
                      className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left ${
                        active ? 'bg-violet-500/20' : 'hover:bg-violet-500/10'
                      }`}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlightIndex(current)}
                      onClick={() => insertHfElement(element)}
                    >
                      <div className="h-7 w-7 shrink-0 overflow-hidden rounded bg-violet-500/25">
                        {element.previewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={element.previewUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-violet-100">
                            {element.label.slice(0, 1).toUpperCase() || 'E'}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] text-violet-100">{element.label}</p>
                        <p className="truncate text-[9px] text-violet-300/55">Higgsfield element</p>
                      </div>
                    </button>
                  );
                });
              })()
            )}
          </div>,
          document.body,
        )
      : null;

  if (readOnly) {
    return (
      <div className={`nodrag nowheel w-full text-[11px] leading-snug ${styles.readOnly}`}>
        {value ? (
          <PromptDisplay storedValue={value} references={references} hfElements={hfElementsMerged} />
        ) : (
          <span className={styles.placeholder}>{placeholder}</span>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full">
      {mentionMenu}
      <div className="mention-editor-shell relative w-full cursor-text">
        {isEmpty && (
          <span
            className={`mention-editor-placeholder pointer-events-none absolute inset-0 text-[11px] leading-snug ${styles.placeholder}`}
            aria-hidden
          >
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          contentEditable
          suppressContentEditableWarning
          dir="ltr"
          spellCheck={false}
          className={`mention-editor-content nodrag nowheel w-full cursor-text whitespace-pre-wrap break-words outline-none [direction:ltr] [unicode-bidi:isolate] ${styles.editor}`}
          onInput={handleInput}
          onKeyDown={onKeyDown}
          onClick={onEditorClick}
          onMouseOver={onEditorMouseOver}
          onMouseOut={onEditorMouseOut}
          onPointerDown={(e) => e.stopPropagation()}
          onFocus={() => {
            isFocusedRef.current = true;
            updateMenuPosition();
          }}
          onBlur={() => {
            isFocusedRef.current = false;
            window.setTimeout(() => closeMention(), 150);
          }}
        />
      </div>
    </div>
  );
}

function HfElementChipVisual({ label, previewUrl }: { label: string; previewUrl?: string }) {
  return (
    <span className="mention-pill-inline hf-element-pill-inline" title={`Higgsfield: @${label}`}>
      <span className="mention-chip-preview hf-element-chip-preview">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[8px] font-semibold text-violet-100">
            {label.slice(0, 1).toUpperCase() || 'E'}
          </span>
        )}
      </span>
      <span className="mention-chip-label">@{label}</span>
    </span>
  );
}

function MentionChipVisual({
  label,
  previewUrl,
}: {
  label: string;
  previewUrl: string | null;
}) {
  return (
    <span className="mention-pill-inline" title={`@${label}`}>
      <span className="mention-chip-preview">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img {...assetPreviewProps(previewUrl)} alt="" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[8px] text-white/35">
            ·
          </span>
        )}
      </span>
      <span className="mention-chip-label">@{label}</span>
    </span>
  );
}

export function PromptDisplay({
  storedValue,
  references,
  hfElements = [],
}: {
  storedValue: string;
  references: ConnectedReferenceNode[];
  hfElements?: CachedHfElement[];
}) {
  const referenceByNodeId = useMemo(
    () => new Map(references.map((r) => [r.nodeId, r])),
    [references],
  );
  const hfElementsById = useMemo(
    () => new Map(hfElements.map((e) => [e.id.toLowerCase(), e])),
    [hfElements],
  );
  const segments = useMemo(() => parseStoredSegments(storedValue), [storedValue]);

  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === 'text') {
          return (
            <span key={index} className="mention-text-run text-white/90">
              {segment.text}
            </span>
          );
        }
        if (segment.kind === 'hf-element') {
          const cached = hfElementsById.get(segment.elementId.toLowerCase());
          return (
            <HfElementChipVisual
              key={`${segment.elementId}-${index}`}
              label={segment.label}
              previewUrl={cached?.previewUrl}
            />
          );
        }
        const ref = referenceByNodeId.get(segment.nodeId);
        const label = ref?.displayName ?? segment.nodeId;
        return (
          <MentionChipVisual
            key={`${segment.nodeId}-${index}`}
            label={label}
            previewUrl={ref?.previewUrl ?? null}
          />
        );
      })}
    </>
  );
}

/** Badge count of wired image references for overlay UI. */
export function useWiredImageInputCount(nodeId: string): number {
  const edges = useStore((s) => s.edges);
  return useMemo(() => {
    const sources = new Set<string>();
    for (const e of edges) {
      if (e.target === nodeId && e.targetHandle?.startsWith('image_')) {
        sources.add(e.source);
      }
    }
    return sources.size;
  }, [edges, nodeId]);
}
