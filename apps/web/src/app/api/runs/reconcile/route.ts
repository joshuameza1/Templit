import { NextResponse } from 'next/server';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';
import {
  isOrphanedRunningRun,
  isStaleActiveRun,
} from '@/lib/reconcileRuns';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let workflowId: string;
  try {
    const body = (await req.json()) as { workflowId?: string };
    if (!body.workflowId) {
      return NextResponse.json({ error: 'workflowId is required' }, { status: 400 });
    }
    workflowId = body.workflowId;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { data: workflow } = await admin
    .from('workflows')
    .select('id, workspace_id')
    .eq('id', workflowId)
    .maybeSingle();
  if (!workflow) return NextResponse.json({ error: 'Workflow not found' }, { status: 404 });

  const role = await getWorkspaceRole(admin, workflow.workspace_id, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  const { data: active, error: selectError } = await admin
    .from('runs')
    .select('id, status, created_at, started_at')
    .eq('workflow_id', workflowId)
    .in('status', ['queued', 'running']);

  if (selectError) return NextResponse.json({ error: selectError.message }, { status: 500 });

  const staleIds: string[] = [];
  for (const run of active ?? []) {
    if (isStaleActiveRun(run)) {
      staleIds.push(run.id);
      continue;
    }
    if (run.status === 'running') {
      const { data: nodeRuns } = await admin
        .from('node_runs')
        .select('status')
        .eq('run_id', run.id);
      if (isOrphanedRunningRun(run, nodeRuns ?? [])) {
        staleIds.push(run.id);
      }
    }
  }

  if (staleIds.length === 0) {
    return NextResponse.json({ reconciled: 0 });
  }

  const now = new Date().toISOString();
  const { error: runError } = await admin
    .from('runs')
    .update({
      status: 'failed',
      finished_at: now,
      error: 'Run timed out',
    })
    .in('id', staleIds);

  if (runError) return NextResponse.json({ error: runError.message }, { status: 500 });

  await admin
    .from('node_runs')
    .update({
      status: 'failed',
      error: 'Run timed out',
      finished_at: now,
    })
    .in('run_id', staleIds)
    .in('status', ['pending', 'running']);

  return NextResponse.json({ reconciled: staleIds.length });
}
