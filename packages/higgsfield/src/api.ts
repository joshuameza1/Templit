import { higgsfieldAuthErrorMessage, readHiggsfieldAccessToken } from './auth';
import { HiggsfieldCliError, runHiggsfieldCli } from './cli';
import type { HiggsfieldJob } from './types';

const DEFAULT_API = 'https://fnf.higgsfield.ai';

export function higgsfieldApiBase(): string {
  return process.env.HIGGSFIELD_API_URL?.trim() || DEFAULT_API;
}

async function readAccessToken(): Promise<string> {
  return readHiggsfieldAccessToken();
}

/** True when the prompt must be submitted via API (CLI mangles `@` tokens). */
export function higgsfieldPromptNeedsApiDelivery(
  prompt: string,
  referenceElements?: readonly unknown[],
): boolean {
  return (
    prompt.includes('@') ||
    prompt.includes('<<<') ||
    (referenceElements?.length ?? 0) > 0
  );
}

export async function higgsfieldCreateJob(opts: {
  jobSetType: string;
  params: Record<string, unknown>;
}): Promise<string> {
  const token = await readAccessToken();
  const res = await fetch(`${higgsfieldApiBase()}/agents/jobs`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      job_set_type: opts.jobSetType,
      params: opts.params,
    }),
  });

  const body = await res.text();
  if (!res.ok) {
    throw new HiggsfieldCliError(higgsfieldAuthErrorMessage(res.status, body), res.status, body);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new HiggsfieldCliError('Higgsfield API returned invalid JSON');
  }

  const jobId = Array.isArray(parsed) ? parsed[0] : parsed;
  if (typeof jobId !== 'string' || !jobId) {
    throw new HiggsfieldCliError('Higgsfield API returned no job id');
  }
  return jobId;
}

export async function higgsfieldWaitForJob(
  jobId: string,
  waitTimeoutMs: number,
): Promise<HiggsfieldJob> {
  const { stdout } = await runHiggsfieldCli(
    [
      'generate',
      'wait',
      jobId,
      '--json',
      '--timeout',
      `${Math.max(1, Math.ceil(waitTimeoutMs / 1000))}s`,
    ],
    { timeoutMs: waitTimeoutMs + 30_000 },
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new HiggsfieldCliError('Higgsfield returned invalid JSON while waiting');
  }

  const job = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!job || typeof job !== 'object') {
    throw new HiggsfieldCliError('Higgsfield returned an empty job response');
  }
  return job as HiggsfieldJob;
}
