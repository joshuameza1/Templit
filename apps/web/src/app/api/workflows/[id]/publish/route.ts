import { NextResponse } from 'next/server';
import { validateEdges } from '@templit/engine';
import { deriveWorkflowInterface, normalizeWorkflowDocument, parseWorkflowDocument, validateWorkflowForPublish } from '@templit/schema';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: workflow } = await admin
    .from('workflows')
    .select('id, workspace_id, draft_document')
    .eq('id', id)
    .maybeSingle();
  if (!workflow) return NextResponse.json({ error: 'Workflow not found' }, { status: 404 });

  const role = await getWorkspaceRole(admin, workflow.workspace_id, user.id);
  if (role !== 'admin' && role !== 'editor') {
    return NextResponse.json({ error: 'Only Admins and Editors can publish' }, { status: 403 });
  }

  // Optionally accept a document in the body; default to the saved draft.
  let documentJson: unknown = workflow.draft_document;
  try {
    const body = (await req.json()) as { document?: unknown };
    if (body?.document) documentJson = body.document;
  } catch {
    // empty body is fine
  }

  let document;
  let iface;
  try {
    document = normalizeWorkflowDocument(parseWorkflowDocument(documentJson));
    iface = deriveWorkflowInterface(document);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const publishIssues = validateWorkflowForPublish(document);
  if (publishIssues.length > 0) {
    return NextResponse.json(
      { error: publishIssues[0]?.message ?? 'Workflow is not ready to publish', issues: publishIssues },
      { status: 422 },
    );
  }

  const issues = validateEdges(document);
  if (issues.length > 0) {
    return NextResponse.json({ error: 'Cannot publish with invalid connections', issues }, { status: 422 });
  }

  const { data: latest } = await admin
    .from('workflow_versions')
    .select('version')
    .eq('workflow_id', workflow.id)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = (latest?.version ?? 0) + 1;

  const { data: version, error } = await admin
    .from('workflow_versions')
    .insert({
      workflow_id: workflow.id,
      version: nextVersion,
      document,
      interface: iface,
      published_by: user.id,
    })
    .select('id, version')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ versionId: version.id, version: version.version, interface: iface });
}
