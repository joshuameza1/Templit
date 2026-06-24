import type { PortValue, NodeOutputs } from './run';
import {
  extractMentionNodeIds,
  getNodeDisplayName,
  MENTION_TOKEN_RE,
  mentionToken,
  readActiveGenerationOutput,
  readExecutionMetaFromOutput,
  readGenerationIndex,
  readGenerations,
  readNodeAssetOutput,
  sanitizeNodeOutput,
  type ComfyImageRef,
  type WorkflowDocument,
} from '@templit/schema';
import { getResolvableImageOutputs } from './static';
import { readAssetUrl, readComfyImageRef } from './values';
import {
  flattenWiredPortValues,
  valuesForPort,
  type InputEdgeRef,
} from './wiredPorts';

export type { InputEdgeRef } from './wiredPorts';
export { flattenWiredPortValues, valuesForPort } from './wiredPorts';

/** ComfyUI file ref from an asset port, execution snapshot, or generation history meta. */
function readComfyFromSources(
  image: PortValue | undefined,
  outputRecord?: Record<string, unknown>,
  historyMeta?: { comfyImage?: ComfyImageRef },
): ComfyImageRef | undefined {
  return (
    readComfyImageRef(image) ??
    (outputRecord ? readExecutionMetaFromOutput(outputRecord)?.comfyImage : undefined) ??
    historyMeta?.comfyImage
  );
}

function activeGenerationMeta(
  params: Record<string, unknown>,
): { comfyImage?: ComfyImageRef } | undefined {
  const items = readGenerations(params);
  if (items.length === 0) return undefined;
  const index = readGenerationIndex(params, items);
  return items[index]?.meta;
}

export interface WiredImageInput {
  sourceNodeId: string;
  portId: string;
  label: string;
  url: string;
  comfy?: ComfyImageRef;
}

export function assetUrlFromPortValue(value: PortValue | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.length > 0) return value;
  if (Array.isArray(value)) return null;
  return readAssetUrl(value);
}

/** Collect wired reference images from multi-connect input edges (connection order). */
export function wiredImageReferences(
  portId: string,
  inputs: Record<string, PortValue | undefined>,
  edges: InputEdgeRef[] | undefined,
): WiredImageInput[] {
  if (!edges?.length) {
    return wiredImageInputsFromRecord(inputs);
  }

  const out: WiredImageInput[] = [];
  for (const { value, edge } of flattenPortImageValues(inputs[portId], edges)) {
    const url = assetUrlFromPortValue(value);
    out.push({
      sourceNodeId: edge.source,
      portId,
      label: edge.sourceLabel,
      url: url ?? '',
      comfy: readComfyImageRef(value),
    });
  }

  return out;
}

function flattenPortImageValues(
  portValue: PortValue | undefined,
  edges: InputEdgeRef[],
): { value: PortValue | undefined; edge: InputEdgeRef }[] {
  if (edges.length === 0) return [];

  if (edges.length === 1) {
    return valuesForPort(portValue).map((value) => ({ value, edge: edges[0]! }));
  }

  const edgeValues = Array.isArray(portValue) ? portValue : edges.map(() => portValue);
  const out: { value: PortValue | undefined; edge: InputEdgeRef }[] = [];
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i]!;
    const items = valuesForPort(edgeValues[i]);
    for (const value of items) {
      out.push({ value, edge });
    }
  }
  return out;
}

/** Legacy: one image per image_* port key. */
export function wiredImageInputsFromRecord(
  inputs: Record<string, PortValue | undefined>,
  labels?: Record<string, string>,
): WiredImageInput[] {
  const out: WiredImageInput[] = [];
  for (const [key, value] of Object.entries(inputs)) {
    if (!key.startsWith('image_')) continue;
    for (const item of valuesForPort(value)) {
      const url = assetUrlFromPortValue(item);
      if (!url) continue;
      const index = Number(key.split('_')[1]) || out.length + 1;
      out.push({
        sourceNodeId: '',
        portId: key,
        label: labels?.[key] ?? `Image ${index}`,
        url,
        comfy: readComfyImageRef(item),
      });
    }
  }
  out.sort((a, b) => {
    const ai = Number(a.portId.split('_')[1]) || 0;
    const bi = Number(b.portId.split('_')[1]) || 0;
    return ai - bi;
  });
  return out;
}

export interface ResolvedImagePrompt {
  prompt: string;
  /** Reference image URLs in resolved reference order (prompt mentions first, then wired). */
  imageUrls: string[];
}

export type ResolveMentionedImage = (nodeId: string) => WiredImageInput | null;

/** Mention tokens that reference a node still present on the canvas. */
export function mentionNodeIdsInDocument(doc: WorkflowDocument, prompt: string): string[] {
  const ids = new Set(doc.nodes.map((n) => n.id));
  return extractMentionNodeIds(prompt).filter((id) => ids.has(id));
}

/** Resolve an @mentioned canvas node to a reference image (wired outputs, params, or history). */
export function resolveImageReferenceFromNode(
  doc: WorkflowDocument,
  nodeId: string,
  nodeOutputs: Record<string, NodeOutputs>,
): WiredImageInput | null {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node) return null;

  const label = getNodeDisplayName(node, doc.nodes);

  const historyMeta = activeGenerationMeta(node.params);

  const fromImage = (
    image: PortValue | undefined,
    outputRecord?: Record<string, unknown>,
  ): WiredImageInput | null => {
    const url = assetUrlFromPortValue(image);
    if (!url) return null;
    const comfy = readComfyFromSources(image, outputRecord, historyMeta);
    return {
      sourceNodeId: nodeId,
      portId: 'image',
      label,
      url,
      ...(comfy ? { comfy } : {}),
    };
  };

  // Active generation carousel index — same source the canvas preview uses.
  const activeHistory = readActiveGenerationOutput(node.params);
  if (activeHistory?.image) {
    const hit = fromImage(
      sanitizeNodeOutput(activeHistory).image as PortValue | undefined,
      activeHistory,
    );
    if (hit) return hit;
  }

  // Params asset (media nodes) or legacy generation migration.
  const paramImage = readNodeAssetOutput(node.params, 'image')?.image as PortValue | undefined;
  const fromParams = fromImage(paramImage);
  if (fromParams) return fromParams;

  const staticOutputs = getResolvableImageOutputs(node);
  if (staticOutputs?.image !== undefined) {
    const hit = fromImage(staticOutputs.image as PortValue);
    if (hit) return hit;
  }

  const liveImage = nodeOutputs[nodeId]?.image;
  if (liveImage !== undefined) {
    const hit = fromImage(
      liveImage,
      nodeOutputs[nodeId] as Record<string, unknown> | undefined,
    );
    if (hit) return hit;
  }

  return null;
}

/** Read a wired image port, falling back to the source node's active canvas output. */
export function resolveWiredImagePortValue(
  doc: WorkflowDocument,
  sourceNodeId: string,
  sourcePort: string,
  nodeOutputs: Record<string, NodeOutputs>,
): PortValue | undefined {
  const cached = nodeOutputs[sourceNodeId]?.[sourcePort];
  const cachedUrl = assetUrlFromPortValue(cached);
  const cachedComfy = readComfyImageRef(cached);

  if (sourcePort === 'image' || sourcePort.startsWith('image_')) {
    const resolved = resolveImageReferenceFromNode(doc, sourceNodeId, nodeOutputs);
    if (resolved?.url) {
      const comfy = resolved.comfy ?? cachedComfy;
      if (!cachedUrl || resolved.url === cachedUrl) {
        return {
          kind: 'asset',
          url: resolved.url,
          mime: 'image/png',
          ...(comfy ? { comfy } : {}),
        };
      }
    }
  }

  if (cachedUrl) return cached;
  return cached;
}

const LEGACY_REF_TOKEN =
  /@(image_\d+|image\s*\d+|Image\s*\d+|[a-zA-Z][\w\s#-]*)/gi;

function normalizeRefKey(raw: string): string {
  const trimmed = raw.trim();
  const imageMatch = /^image[_\s-]*(\d+)$/i.exec(trimmed);
  if (imageMatch) return `image_${imageMatch[1]}`;
  return trimmed.toLowerCase();
}

function wiredItemKey(item: WiredImageInput): string {
  return item.sourceNodeId || item.portId;
}

/** 1-based index of a wired reference in connection order. */
function imageNumberForWiredItem(wired: WiredImageInput[], item: WiredImageInput): number {
  const key = wiredItemKey(item);
  const idx = wired.findIndex((w) => wiredItemKey(w) === key);
  return idx >= 0 ? idx + 1 : 0;
}

function replaceNodeMentions(prompt: string, wired: WiredImageInput[]): string {
  const byNode = new Map(wired.filter((w) => w.sourceNodeId).map((w) => [w.sourceNodeId, w]));

  return prompt.replace(MENTION_TOKEN_RE, (_match, nodeId: string) => {
    const hit = byNode.get(nodeId);
    if (!hit) return '';
    const n = imageNumberForWiredItem(wired, hit);
    return n > 0 ? `image ${n}` : '';
  });
}

function replaceLegacyMentions(prompt: string, wired: WiredImageInput[]): string {
  const byPort = new Map(wired.map((w) => [w.portId, w]));
  const byLabel = new Map(wired.map((w) => [w.label.toLowerCase(), w]));

  return prompt.replace(LEGACY_REF_TOKEN, (_match, token: string) => {
    const key = normalizeRefKey(token);
    const hit =
      byPort.get(key) ??
      byLabel.get(key) ??
      wired.find((w) => w.label.toLowerCase().startsWith(key));
    if (!hit) return '';
    const n = imageNumberForWiredItem(wired, hit);
    return n > 0 ? `image ${n}` : '';
  });
}

/**
 * Build the effective reference list: @mentions in prompt order first, then any
 * wired images not already included (connection order).
 */
export function collectImageReferences(
  prompt: string,
  wired: WiredImageInput[],
  resolveMention?: ResolveMentionedImage,
): WiredImageInput[] {
  const wiredByNode = new Map(
    wired.filter((w) => w.sourceNodeId).map((w) => [w.sourceNodeId, w]),
  );
  const seen = new Set<string>();
  const out: WiredImageInput[] = [];

  const add = (item: WiredImageInput | null | undefined) => {
    if (!item?.url) return;
    const key = wiredItemKey(item);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  const pickMentionSource = (nodeId: string): WiredImageInput | null | undefined => {
    const wiredHit = wiredByNode.get(nodeId);
    const mentionHit = resolveMention?.(nodeId);
    const primary = mentionHit?.url ? mentionHit : wiredHit?.url ? wiredHit : null;
    if (!primary) return null;
    const comfy = primary.comfy ?? wiredHit?.comfy ?? mentionHit?.comfy;
    if (comfy && !primary.comfy) return { ...primary, comfy };
    return primary;
  };

  for (const nodeId of extractMentionNodeIds(prompt)) {
    add(pickMentionSource(nodeId));
  }

  for (const item of wired) {
    if (!item.url) continue;
    const key = wiredItemKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }

  return out;
}

/**
 * Resolve @mentions to Atlas-friendly "image N" labels and ordered reference URLs.
 * Image numbers follow the resolved reference list (prompt mention order first).
 *
 * For ComfyUI Qwen Image Edit with 2+ references, use this so the prompt contains
 * `image 1`, `image 2`, … For a single reference, use {@link stripPromptMentions}.
 */
export function resolveImagePromptReferences(
  prompt: string,
  wired: WiredImageInput[],
  resolveMention?: ResolveMentionedImage,
): ResolvedImagePrompt {
  const resolved = collectImageReferences(prompt, wired, resolveMention);
  const populated = resolved.filter((w) => w.url);
  if (populated.length === 0) {
    return { prompt: prompt.trim(), imageUrls: [] };
  }

  let text = replaceNodeMentions(prompt, resolved);
  text = replaceLegacyMentions(text, resolved);

  return {
    prompt: text.replace(/\s{2,}/g, ' ').trim(),
    imageUrls: resolved.map((w) => w.url).filter((url) => url.length > 0),
  };
}

/** Remove @mention tokens — for ComfyUI edit workflows that wire images separately. */
export function stripPromptMentions(
  prompt: string,
  resolveLabel?: (nodeId: string) => string | null,
): string {
  let text = prompt.replace(MENTION_TOKEN_RE, (_full, nodeId: string) => {
    const label = resolveLabel?.(nodeId)?.trim();
    return label ?? '';
  });
  text = replaceLegacyMentions(text, []);
  text = text.replace(/\s{2,}/g, ' ').trim();
  text = text.replace(/\s+in\s*$/i, '').trim();

  const editToBe = /^edit\s+.*?\s+to\s+be\s+(?:a\s+)?/i.exec(text);
  if (editToBe) {
    return `Make it ${text.slice(editToBe[0].length).trim()}`;
  }
  const edit = /^edit\s+(?:the\s+)?(?:image\s+)?/i.exec(text);
  if (edit) {
    return text.slice(edit[0].length).trim();
  }
  return text;
}

export { mentionToken };
