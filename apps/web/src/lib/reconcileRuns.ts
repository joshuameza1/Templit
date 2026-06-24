import { apiFetch } from '@/lib/supabase/client';

/** Queued longer than this was never claimed by a worker. */
export const STALE_QUEUED_MS = 2 * 60 * 1000;
/** Running longer than this is treated as abandoned. Keep above local ComfyUI image timeouts. */
export const STALE_RUNNING_MS = 30 * 60 * 1000;
/** Run claimed as running but no node ever started — worker died before execution. */
export const ORPHANED_RUN_MS = 45 * 1000;

export interface RunTimestamps {
  status: string;
  created_at: string;
  started_at: string | null;
}

export function isStaleActiveRun(run: RunTimestamps, now = Date.now()): boolean {
  if (run.status === 'queued') {
    return now - new Date(run.created_at).getTime() > STALE_QUEUED_MS;
  }
  if (run.status === 'running') {
    const anchor = run.started_at ?? run.created_at;
    return now - new Date(anchor).getTime() > STALE_RUNNING_MS;
  }
  return false;
}

export function isOrphanedRunningRun(
  run: RunTimestamps,
  nodeRuns: { status: string }[],
  now = Date.now(),
): boolean {
  if (run.status !== 'running') return false;
  const anchor = run.started_at ?? run.created_at;
  if (now - new Date(anchor).getTime() <= ORPHANED_RUN_MS) return false;
  if (nodeRuns.length === 0) return true;
  return nodeRuns.every((nr) => nr.status === 'pending');
}

export function isAbandonedRun(
  run: RunTimestamps,
  nodeRuns: { status: string }[],
  now = Date.now(),
): boolean {
  return isStaleActiveRun(run, now) || isOrphanedRunningRun(run, nodeRuns, now);
}

export async function reconcileWorkflowRuns(workflowId: string): Promise<void> {
  const res = await apiFetch('/api/runs/reconcile', {
    method: 'POST',
    body: JSON.stringify({ workflowId }),
  });
  if (!res.ok) {
    console.warn('Run reconcile failed:', await res.text());
  }
}
