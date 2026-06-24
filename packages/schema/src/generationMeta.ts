import { resolveGeneratorPromptFromDocument } from './generationPrompt';
import { MENTION_TOKEN_RE, HF_ELEMENT_MENTION_RE } from './promptMentions';
import type { WorkflowDocument } from './workflow';

/** Values actually sent to the provider (attached to node output by the worker). */
export interface ComfyImageRef {
  filename: string;
  subfolder?: string;
  type?: string;
  /** ComfyUI server base URL this file lives on (for reuse without re-upload). */
  baseUrl?: string;
}

export interface GenerationExecutionMeta {
  prompt?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  frameRate?: number;
  model?: string;
  comfyImage?: ComfyImageRef;
}

export const GENERATION_EXECUTION_META_KEY = '_execution';

/** Filesystem-safe basename from a prompt (used for generation downloads). */
export function promptToDownloadBasename(
  prompt: string | undefined | null,
  fallback: string,
  maxLen = 120,
): string {
  if (!prompt?.trim()) return fallback;
  let text = prompt
    .replace(HF_ELEMENT_MENTION_RE, (_full, label: string) => String(label).trim())
    .replace(MENTION_TOKEN_RE, '')
    .replace(/[@\[\]]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return fallback;
  if (text.length > maxLen) text = text.slice(0, maxLen).trim();
  return text;
}

/** Distinguishes user uploads from workflow generations. */
export type MediaOrigin = 'generation' | 'upload';

/** Snapshot of the job that produced a generation (stored on each history entry). */
export interface GenerationJobMeta {
  origin: MediaOrigin;
  runId?: string;
  nodeId?: string;
  nodeType?: string;
  model?: string;
  modelSource?: 'api' | 'higgsfield';
  prompt?: string;
  aspectRatio?: string;
  resolutionTier?: string;
  width?: number;
  height?: number;
  /** Video generation frame count (Wan / ComfyUI `length` param). */
  frameCount?: number;
  steps?: number;
  duration?: number;
  fileName?: string;
  fileSize?: number;
  mime?: string;
  assetId?: string;
  runCreatedAt?: string;
  runStartedAt?: string;
  /** Set when workspace Atlas dry-run mode skipped the API call. */
  dryRun?: boolean;
  /** ComfyUI-native file ref when output was produced locally (skip re-upload on chained gens). */
  comfyImage?: ComfyImageRef;
  atlasRequest?: {
    api: string;
    endpoint: string;
    model: string;
    body: Record<string, unknown>;
  };
}

export function buildUploadMeta(opts: {
  nodeId: string;
  nodeType: string;
  fileName: string;
  fileSize: number;
  mime: string;
  assetId?: string;
  width?: number;
  height?: number;
  duration?: number;
}): GenerationJobMeta {
  return {
    origin: 'upload',
    nodeId: opts.nodeId,
    nodeType: opts.nodeType,
    fileName: opts.fileName,
    fileSize: opts.fileSize,
    mime: opts.mime,
    assetId: opts.assetId,
    width: opts.width,
    height: opts.height,
    duration: opts.duration,
  };
}

export function readExecutionMetaFromOutput(
  output: Record<string, unknown>,
): GenerationExecutionMeta | undefined {
  const raw = output[GENERATION_EXECUTION_META_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  return raw as GenerationExecutionMeta;
}

export function buildJobMetaFromNodeParams(
  nodeId: string,
  nodeType: string,
  params: Record<string, unknown>,
  run?: { id: string; created_at: string; started_at?: string | null },
  doc?: WorkflowDocument,
): GenerationJobMeta {
  const width = Number(params.width);
  const height = Number(params.height);
  const steps = Number(params.steps);
  const length = Number(params.length);

  const modelRef = typeof params.model === 'string' ? params.model : '';
  const durationParam = Number(params.duration);
  const duration =
    Number.isFinite(durationParam) && durationParam > 0 ? Math.trunc(durationParam) : undefined;

  const resolvedPrompt = doc ? resolveGeneratorPromptFromDocument(doc, nodeId) : undefined;
  const inlinePrompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';

  return {
    origin: 'generation',
    runId: run?.id,
    nodeId,
    nodeType,
    model: modelRef || undefined,
    modelSource:
      params.modelSource === 'api' || params.modelSource === 'higgsfield'
        ? params.modelSource
        : undefined,
    prompt: resolvedPrompt || inlinePrompt || undefined,
    aspectRatio: typeof params.aspectRatio === 'string' ? params.aspectRatio : undefined,
    resolutionTier:
      typeof params.resolutionTier === 'string' ? params.resolutionTier : undefined,
    width: Number.isFinite(width) && width > 0 ? width : undefined,
    height: Number.isFinite(height) && height > 0 ? height : undefined,
    duration,
    frameCount: Number.isFinite(length) && length > 0 ? Math.trunc(length) : undefined,
    steps: Number.isFinite(steps) && steps > 0 ? Math.trunc(steps) : undefined,
    runCreatedAt: run?.created_at,
    runStartedAt: run?.started_at ?? undefined,
  };
}

export function mergeExecutionMeta(
  base: GenerationJobMeta,
  execution?: GenerationExecutionMeta,
): GenerationJobMeta {
  if (!execution) return base;
  return {
    ...base,
    prompt: execution.prompt?.trim() || base.prompt,
    duration: execution.durationSec ?? base.duration,
    width: execution.width ?? base.width,
    height: execution.height ?? base.height,
    model: execution.model ?? base.model,
    comfyImage: execution.comfyImage ?? base.comfyImage,
  };
}
