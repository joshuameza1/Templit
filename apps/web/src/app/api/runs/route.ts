import { NextResponse } from 'next/server';
import { hydrateResolvableOutputs, planExecution, validateEdges, type NodeOutputs, type PortValue } from '@templit/engine';
import { parseWorkflowDocument, normalizeWorkflowDocument, type WorkflowDocument } from '@templit/schema';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

interface RunRequestBody {
  workflowId: string;
  document?: unknown;
  targets?: string[];
  cachedOutputs?: Record<string, Record<string, unknown>>;
  workflowInputs?: Record<string, unknown>;
}

export async function POST(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: RunRequestBody;
  try {
    body = (await req.json()) as RunRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { data: workflow } = await admin
    .from('workflows')
    .select('id, workspace_id, draft_document')
    .eq('id', body.workflowId)
    .maybeSingle();
  if (!workflow) return NextResponse.json({ error: 'Workflow not found' }, { status: 404 });

  const role = await getWorkspaceRole(admin, workflow.workspace_id, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  let document: WorkflowDocument;
  let workflowVersionId: string | null = null;
  let targets = body.targets;

  if (role === 'viewer') {
    // Viewers run the latest PUBLISHED version only (locked decision).
    const { data: version } = await admin
      .from('workflow_versions')
      .select('id, document')
      .eq('workflow_id', workflow.id)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!version) {
      return NextResponse.json({ error: 'This workflow has no published version' }, { status: 403 });
    }
    document = parseWorkflowDocument(version.document);
    workflowVersionId = version.id;
    targets = undefined; // viewers always run the full published graph
  } else {
    try {
      document = normalizeWorkflowDocument(parseWorkflowDocument(body.document ?? workflow.draft_document));
    } catch (err) {
      return NextResponse.json(
        { error: `Invalid workflow document: ${(err as Error).message}` },
        { status: 400 },
      );
    }
  }

  // Structural validation (strict typing) + hard-block planning.
  const edgeIssues = validateEdges(document);
  if (edgeIssues.length > 0) {
    return NextResponse.json({ error: 'Invalid connections', issues: edgeIssues }, { status: 422 });
  }

  const cachedOutputs: Record<string, NodeOutputs> = {
    ...((body.cachedOutputs ?? {}) as Record<string, NodeOutputs>),
  };
  const workflowInputs = (body.workflowInputs ?? {}) as Record<string, PortValue>;
  hydrateResolvableOutputs(document, cachedOutputs, workflowInputs);
  const plan = planExecution(document, {
    targets,
    cachedOutputs,
    workflowInputs,
  });
  if (plan.blocked.length > 0) {
    return NextResponse.json(
      { error: 'Run blocked — missing required inputs', blocked: plan.blocked },
      { status: 422 },
    );
  }

  const { data: run, error } = await admin
    .from('runs')
    .insert({
      workspace_id: workflow.workspace_id,
      workflow_id: workflow.id,
      workflow_version_id: workflowVersionId,
      document,
      target: targets ?? null,
      inputs: body.workflowInputs ?? {},
      cached_outputs: cachedOutputs,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Seed pending node rows immediately so the canvas shows activity before the worker claims the run.
  if (plan.order.length > 0) {
    const { error: nodeError } = await admin.from('node_runs').upsert(
      plan.order.map((nodeId) => ({ run_id: run.id, node_id: nodeId, status: 'pending' })),
      { onConflict: 'run_id,node_id' },
    );
    if (nodeError) {
      console.warn(`[runs] failed to seed node_runs for ${run.id}:`, nodeError.message);
    }
  }

  return NextResponse.json({ runId: run.id });
}
