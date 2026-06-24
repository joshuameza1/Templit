/** Canvas node mention stored in prompts: `@[node-id]` (not `@[label](uuid)`). */
export const MENTION_TOKEN_RE = /@\[([^\]\s]+)\](?!\()/g;

/** Higgsfield Cinema Studio element: `@[Label](uuid)`. */
export const HF_ELEMENT_MENTION_RE = /@\[([^\]]+)\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/gi;

export interface HiggsfieldElementMention {
  label: string;
  id: string;
  previewUrl?: string;
  category?: string;
}

export type PromptSegment =
  | { kind: 'text'; text: string }
  | { kind: 'node-mention'; nodeId: string; text: string }
  | { kind: 'hf-element'; label: string; elementId: string; text: string };

export function mentionToken(nodeId: string): string {
  return `@[${nodeId}]`;
}

export function higgsfieldElementToken(label: string, id: string): string {
  return `@[${label}](${id})`;
}

export function extractMentionNodeIds(prompt: string): string[] {
  const ids: string[] = [];
  const re = new RegExp(MENTION_TOKEN_RE.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(prompt)) !== null) {
    ids.push(match[1]!);
  }
  return ids;
}

export function extractHiggsfieldElementMentions(prompt: string): HiggsfieldElementMention[] {
  const out: HiggsfieldElementMention[] = [];
  const seen = new Set<string>();
  const re = new RegExp(HF_ELEMENT_MENTION_RE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = re.exec(prompt)) !== null) {
    const id = match[2]!.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ label: match[1]!, id: match[2]! });
  }
  return out;
}

export function promptHasHiggsfieldElements(prompt: string): boolean {
  return new RegExp(HF_ELEMENT_MENTION_RE.source, 'i').test(prompt);
}

/** Payload Higgsfield expects in `reference_elements` job params. */
export interface HiggsfieldReferenceElement {
  id: string;
  name: string;
  category: string;
  medias: unknown[];
  description: null;
  ip_detected: boolean;
  video_medias: unknown[];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Wired reference used to map canvas @mentions to `<<<image_N>>>`. */
export interface HiggsfieldPromptImageRef {
  sourceNodeId: string;
  portId: string;
  label: string;
}

const HF_LEGACY_REF_TOKEN =
  /@(image_\d+|image\s*\d+|Image\s*\d+|[a-zA-Z][\w\s#-]*)/gi;

function hfNormalizeRefKey(raw: string): string {
  const trimmed = raw.trim();
  const imageMatch = /^image[_\s-]*(\d+)$/i.exec(trimmed);
  if (imageMatch) return `image_${imageMatch[1]}`;
  return trimmed.toLowerCase();
}

function hfWiredItemKey(ref: HiggsfieldPromptImageRef): string {
  return ref.sourceNodeId || ref.portId;
}

function hfImageNumberForRef(
  imageRefs: HiggsfieldPromptImageRef[],
  item: HiggsfieldPromptImageRef,
): number {
  const key = hfWiredItemKey(item);
  const idx = imageRefs.findIndex((ref) => hfWiredItemKey(ref) === key);
  return idx >= 0 ? idx + 1 : 0;
}

function replaceHiggsfieldImageMentions(
  prompt: string,
  imageRefs: HiggsfieldPromptImageRef[],
): string {
  const byNode = new Map(
    imageRefs.filter((ref) => ref.sourceNodeId).map((ref) => [ref.sourceNodeId, ref]),
  );

  let text = prompt.replace(MENTION_TOKEN_RE, (_match, nodeId: string) => {
    const hit = byNode.get(nodeId);
    if (!hit) return '';
    const n = hfImageNumberForRef(imageRefs, hit);
    return n > 0 ? `<<<image_${n}>>>` : '';
  });

  const byPort = new Map(imageRefs.map((ref) => [ref.portId, ref]));
  const byLabel = new Map(imageRefs.map((ref) => [ref.label.toLowerCase(), ref]));

  text = text.replace(HF_LEGACY_REF_TOKEN, (_match, token: string) => {
    const key = hfNormalizeRefKey(token);
    const hit =
      byPort.get(key) ??
      byLabel.get(key) ??
      imageRefs.find((ref) => ref.label.toLowerCase().startsWith(key));
    if (!hit) return '';
    const n = hfImageNumberForRef(imageRefs, hit);
    return n > 0 ? `<<<image_${n}>>>` : '';
  });

  return text.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Convert UI element chips `@[Label](uuid)` into Higgsfield API form `<<<uuid>>>`
 * plus `reference_elements` stubs (HF enriches medias server-side).
 */
export function prepareHiggsfieldElementPrompt(prompt: string): {
  prompt: string;
  referenceElements: HiggsfieldReferenceElement[];
} {
  const mentions = extractHiggsfieldElementMentions(prompt);
  if (mentions.length === 0) {
    return { prompt, referenceElements: [] };
  }

  let text = prompt;
  const referenceElements: HiggsfieldReferenceElement[] = [];
  const seen = new Set<string>();

  for (const mention of mentions) {
    const key = mention.id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    referenceElements.push({
      id: mention.id,
      name: mention.label,
      category: 'character',
      medias: [],
      description: null,
      ip_detected: false,
      video_medias: [],
    });

    const tokenRe = new RegExp(
      `@\\[${escapeRegExp(mention.label)}\\]\\(${escapeRegExp(mention.id)}\\)`,
      'gi',
    );
    text = text.replace(tokenRe, `<<<${mention.id}>>>`);
  }

  return { prompt: text, referenceElements };
}

/**
 * Convert canvas prompt chips into Higgsfield API form:
 * - `@[Label](uuid)` → `<<<uuid>>>` + `reference_elements`
 * - `@[node-id]` / `@Image #1` → `<<<image_1>>>`, `<<<image_2>>>`, …
 *
 * `imageRefs` order must match the `medias` array sent to Higgsfield (see
 * `collectImageReferences` in the engine).
 */
export function prepareHiggsfieldPrompt(
  prompt: string,
  imageRefs: HiggsfieldPromptImageRef[] = [],
): {
  prompt: string;
  referenceElements: HiggsfieldReferenceElement[];
} {
  const elementPrep = prepareHiggsfieldElementPrompt(prompt);
  const text =
    imageRefs.length > 0
      ? replaceHiggsfieldImageMentions(elementPrep.prompt, imageRefs)
      : elementPrep.prompt;
  return { prompt: text, referenceElements: elementPrep.referenceElements };
}

const HF_ELEMENT_UUID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Parse pasted element chip, bare UUID, or Higgsfield share URL. */
export function parseHfElementImport(
  raw: string,
): { kind: 'element'; label: string; id: string } | { kind: 'share-link'; slug: string } | null {
  const text = raw.trim();
  if (!text) return null;

  const chip = text.match(
    /^@\[([^\]]+)\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)$/i,
  );
  if (chip) {
    return { kind: 'element', label: chip[1]!, id: chip[2]! };
  }

  const chipInline = text.match(
    new RegExp(`@\\[([^\\]]+)\\]\\((${HF_ELEMENT_UUID.source})\\)`, 'i'),
  );
  if (chipInline) {
    return { kind: 'element', label: chipInline[1]!, id: chipInline[2]! };
  }

  if (HF_ELEMENT_UUID.test(text) && text.length === 36) {
    return { kind: 'element', label: text, id: text };
  }

  const share = text.match(/higgsfield\.ai\/s\/([A-Za-z0-9_-]+)/i);
  if (share) {
    return { kind: 'share-link', slug: share[1]! };
  }

  return null;
}

/** Parse a stored prompt into canvas mentions, HF element chips, and plain text. */
export function parsePromptSegments(stored: string): PromptSegment[] {
  const segments: PromptSegment[] = [];
  let i = 0;

  while (i < stored.length) {
    if (stored[i] === '@') {
      const rest = stored.slice(i);
      const hf = /^@\[([^\]]+)\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/i.exec(rest);
      if (hf) {
        segments.push({
          kind: 'hf-element',
          label: hf[1]!,
          elementId: hf[2]!,
          text: hf[0],
        });
        i += hf[0].length;
        continue;
      }

      const node = /^@\[([^\]\s]+)\](?!\()/.exec(rest);
      if (node) {
        segments.push({
          kind: 'node-mention',
          nodeId: node[1]!,
          text: node[0],
        });
        i += node[0].length;
        continue;
      }
    }

    let j = i + 1;
    while (j < stored.length && stored[j] !== '@') j++;
    const text = stored.slice(i, j);
    if (text.length > 0) segments.push({ kind: 'text', text });
    i = j;
  }

  return segments;
}
