import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  higgsfieldCreateJob,
  higgsfieldPromptNeedsApiDelivery,
  higgsfieldWaitForJob,
} from './api';
import { HiggsfieldCliError, runHiggsfieldCli } from './cli';
import { higgsfieldResolveImageMediasForApi } from './upload';
import type { HiggsfieldJob, HiggsfieldReferenceElement } from './types';

export interface HiggsfieldGenerateImageOpts {
  model: string;
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
  /** Local file paths or upload UUIDs passed to --image */
  imageInputs?: string[];
  /** Cinema Studio / Nano Banana element refs from `prepareHiggsfieldElementPrompt`. */
  referenceElements?: HiggsfieldReferenceElement[];
  waitTimeoutMs?: number;
  onProgress?: (message: string) => void;
}

function parseWaitResult(stdout: string): HiggsfieldJob {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new HiggsfieldCliError('Higgsfield returned invalid JSON');
  }

  const job = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!job || typeof job !== 'object') {
    throw new HiggsfieldCliError('Higgsfield returned an empty job response');
  }
  const record = job as HiggsfieldJob;
  if (!record.result_url && record.status !== 'completed') {
    throw new HiggsfieldCliError(`Higgsfield job ended without a result (${record.status ?? 'unknown'})`);
  }
  if (!record.result_url) {
    throw new HiggsfieldCliError('Higgsfield completed but returned no result URL');
  }
  return record;
}

export async function higgsfieldGenerateImage(opts: HiggsfieldGenerateImageOpts): Promise<{
  url: string;
  job: HiggsfieldJob;
}> {
  if (higgsfieldPromptNeedsApiDelivery(opts.prompt, opts.referenceElements)) {
    return higgsfieldGenerateImageViaApi(opts);
  }

  const args = [
    'generate',
    'create',
    opts.model,
    '--prompt',
    opts.prompt,
    '--wait',
    '--json',
    '--wait-timeout',
    `${Math.max(1, Math.ceil((opts.waitTimeoutMs ?? 600_000) / 1000))}s`,
  ];

  if (opts.aspectRatio) {
    args.push('--aspect_ratio', opts.aspectRatio);
  }
  if (opts.resolution) {
    args.push('--resolution', opts.resolution);
  }
  for (const image of opts.imageInputs ?? []) {
    args.push('--image', image);
  }

  opts.onProgress?.('Submitting to Higgsfield…');
  const { stdout } = await runHiggsfieldCli(args, {
    timeoutMs: (opts.waitTimeoutMs ?? 600_000) + 30_000,
  });
  const job = parseWaitResult(stdout);
  opts.onProgress?.('Higgsfield: completed');
  return { url: job.result_url!, job };
}

async function higgsfieldGenerateImageViaApi(
  opts: HiggsfieldGenerateImageOpts,
): Promise<{ url: string; job: HiggsfieldJob }> {
  const params: Record<string, unknown> = {
    prompt: opts.prompt,
  };
  if (opts.aspectRatio) params.aspect_ratio = opts.aspectRatio;
  if (opts.resolution) params.resolution = opts.resolution;
  if (opts.imageInputs?.length) {
    params.medias = await higgsfieldResolveImageMediasForApi(
      opts.imageInputs,
      opts.onProgress,
    );
  }
  if (opts.referenceElements?.length) params.reference_elements = opts.referenceElements;

  opts.onProgress?.('Submitting to Higgsfield…');
  const waitTimeoutMs = opts.waitTimeoutMs ?? 600_000;
  const jobId = await higgsfieldCreateJob({
    jobSetType: opts.model,
    params,
  });
  const job = await higgsfieldWaitForJob(jobId, waitTimeoutMs);
  if (!job.result_url && job.status !== 'completed') {
    throw new HiggsfieldCliError(`Higgsfield job ended without a result (${job.status ?? 'unknown'})`);
  }
  if (!job.result_url) {
    throw new HiggsfieldCliError('Higgsfield completed but returned no result URL');
  }
  opts.onProgress?.('Higgsfield: completed');
  return { url: job.result_url, job };
}

export async function higgsfieldGenerateImageFromUrls(
  opts: HiggsfieldGenerateImageOpts & {
    imageUrls: string[];
    fetchBytes: (url: string) => Promise<Uint8Array>;
  },
): Promise<{ url: string; job: HiggsfieldJob }> {
  if (opts.imageUrls.length === 0) {
    return higgsfieldGenerateImage(opts);
  }

  const dir = await mkdtemp(join(tmpdir(), 'templit-hf-'));
  const paths: string[] = [];
  try {
    for (let i = 0; i < opts.imageUrls.length; i++) {
      const bytes = await opts.fetchBytes(opts.imageUrls[i]!);
      const path = join(dir, `ref-${i}.png`);
      await writeFile(path, bytes);
      paths.push(path);
    }
    return await higgsfieldGenerateImage({ ...opts, imageInputs: paths });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
