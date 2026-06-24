'use client';

import { isAbandonedRun } from './reconcileRuns';
import { getSupabase } from './supabase/client';

export interface NodeRunRow {
  node_id: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
  output: Record<string, unknown> | null;
  error: string | null;
}

export interface RunRow {
  id: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';
  outputs: Record<string, unknown> | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
}

export interface RunSnapshot {
  run: RunRow;
  nodeRuns: NodeRunRow[];
}

export const TERMINAL_RUN_STATUSES = new Set(['succeeded', 'failed', 'canceled']);

const POLL_INTERVAL_MS = 3000;
/** Replay finished runs from the last few minutes after refresh (race with completion). */
const RECENT_TERMINAL_MS = 5 * 60 * 1000;

/**
 * Run ids to resume after refresh: in-flight runs plus very recently finished ones.
 */
export async function fetchWorkflowRunsToResume(workflowId: string): Promise<string[]> {
  const supabase = getSupabase();
  const since = new Date(Date.now() - RECENT_TERMINAL_MS).toISOString();

  const [activeRes, recentRes] = await Promise.all([
    supabase
      .from('runs')
      .select('id, created_at')
      .eq('workflow_id', workflowId)
      .in('status', ['queued', 'running'])
      .order('created_at', { ascending: true }),
    supabase
      .from('runs')
      .select('id, created_at')
      .eq('workflow_id', workflowId)
      .in('status', ['succeeded', 'failed', 'canceled'])
      .gte('finished_at', since)
      .order('created_at', { ascending: true }),
  ]);

  const ids = new Set<string>();
  for (const row of activeRes.data ?? []) ids.add(row.id);
  for (const row of recentRes.data ?? []) ids.add(row.id);
  return [...ids];
}

export async function fetchRunSnapshot(runId: string): Promise<RunSnapshot | null> {
  const supabase = getSupabase();
  const [runRes, nodeRes] = await Promise.all([
    supabase
      .from('runs')
      .select('id,status,outputs,error,created_at,started_at')
      .eq('id', runId)
      .maybeSingle(),
    supabase.from('node_runs').select('node_id,status,output,error').eq('run_id', runId),
  ]);
  if (!runRes.data) return null;
  return {
    run: runRes.data as RunRow,
    nodeRuns: (nodeRes.data ?? []) as NodeRunRow[],
  };
}

/**
 * Track a run with Supabase Realtime, with polling as a fallback (locked
 * decision: Realtime when available, polling otherwise). Returns a stop fn.
 */
export function trackRun(runId: string, onUpdate: (snapshot: RunSnapshot) => void): () => void {
  const supabase = getSupabase();
  let stopped = false;

  const fetchSnapshot = async () => {
    if (stopped) return;
    const snapshot = await fetchRunSnapshot(runId);
    if (stopped || !snapshot) return;

    if (
      !TERMINAL_RUN_STATUSES.has(snapshot.run.status) &&
      isAbandonedRun(snapshot.run, snapshot.nodeRuns)
    ) {
      onUpdate({
        run: {
          ...snapshot.run,
          status: 'failed',
          error: snapshot.run.error ?? 'Run timed out',
        },
        nodeRuns: snapshot.nodeRuns.map((nr) =>
          nr.status === 'pending' || nr.status === 'running'
            ? { ...nr, status: 'failed' as const, error: nr.error ?? 'Run timed out' }
            : nr,
        ),
      });
      stop();
      return;
    }

    onUpdate(snapshot);

    if (TERMINAL_RUN_STATUSES.has(snapshot.run.status)) stop();
  };

  const channel = supabase
    .channel(`run-${runId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'node_runs', filter: `run_id=eq.${runId}` },
      fetchSnapshot,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'runs', filter: `id=eq.${runId}` },
      fetchSnapshot,
    )
    .subscribe();

  const interval = setInterval(fetchSnapshot, POLL_INTERVAL_MS);
  void fetchSnapshot();

  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(interval);
    void supabase.removeChannel(channel);
  }

  return stop;
}
