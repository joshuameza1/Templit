import type { SupabaseClient } from '@supabase/supabase-js';

/** Queued longer than this was never claimed by a worker. */
export const STALE_QUEUED_MS = 2 * 60 * 1000;
/** Running longer than this is treated as abandoned. Keep above local ComfyUI image timeouts. */
export const STALE_RUNNING_MS = 30 * 60 * 1000;
/** Run claimed as running but no node ever started — worker died before execution. */
export const ORPHANED_RUN_MS = 45 * 1000;

interface RunTimestamps {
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

/**
 * On worker boot nothing can legitimately be `running` — mark those runs failed so
 * the canvas unlocks after a worker restart/crash.
 */
export async function recoverInterruptedRuns(
  supabase: SupabaseClient,
  workflowId?: string,
): Promise<number> {
  let query = supabase.from('runs').update({
    status: 'failed',
    finished_at: new Date().toISOString(),
    error: 'Worker restarted — run interrupted',
  }).eq('status', 'running');

  if (workflowId) query = query.eq('workflow_id', workflowId);

  const { data: runs, error } = await query.select('id');
  if (error) {
    console.error('recoverInterruptedRuns failed:', error.message);
    return 0;
  }

  const runIds = (runs ?? []).map((r) => r.id);
  if (runIds.length === 0) return 0;

  const { error: nodeError } = await supabase
    .from('node_runs')
    .update({
      status: 'failed',
      error: 'Worker restarted — run interrupted',
      finished_at: new Date().toISOString(),
    })
    .in('run_id', runIds)
    .in('status', ['pending', 'running']);

  if (nodeError) console.error('recoverInterruptedRuns node_runs failed:', nodeError.message);

  console.log(`Recovered ${runIds.length} interrupted run(s)`);
  return runIds.length;
}

/** Fail queued/running runs that exceeded stale thresholds. */
export async function reconcileStaleRuns(
  supabase: SupabaseClient,
  workflowId?: string,
): Promise<number> {
  let selectQuery = supabase
    .from('runs')
    .select('id, status, created_at, started_at')
    .in('status', ['queued', 'running']);

  if (workflowId) selectQuery = selectQuery.eq('workflow_id', workflowId);

  const { data: active, error } = await selectQuery;
  if (error) {
    console.error('reconcileStaleRuns select failed:', error.message);
    return 0;
  }

  const staleIds: string[] = [];
  for (const run of active ?? []) {
    if (isStaleActiveRun(run as RunTimestamps)) {
      staleIds.push(run.id);
      continue;
    }
    if (run.status === 'running') {
      const { data: nodeRuns } = await supabase
        .from('node_runs')
        .select('status')
        .eq('run_id', run.id);
      if (isOrphanedRunningRun(run as RunTimestamps, nodeRuns ?? [])) {
        staleIds.push(run.id);
      }
    }
  }

  if (staleIds.length === 0) return 0;

  const now = new Date().toISOString();
  const { error: runError } = await supabase
    .from('runs')
    .update({
      status: 'failed',
      finished_at: now,
      error: 'Run timed out',
    })
    .in('id', staleIds);

  if (runError) {
    console.error('reconcileStaleRuns update failed:', runError.message);
    return 0;
  }

  await supabase
    .from('node_runs')
    .update({
      status: 'failed',
      error: 'Run timed out',
      finished_at: now,
    })
    .in('run_id', staleIds)
    .in('status', ['pending', 'running']);

  console.log(`Reconciled ${staleIds.length} stale run(s)`);
  return staleIds.length;
}
