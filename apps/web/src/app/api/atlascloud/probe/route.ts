import { NextResponse } from 'next/server';
import { probeAtlasCloud } from '@templit/atlascloud';
import { getWorkspaceCredential } from '@/lib/credentials/server';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    workspaceId?: string;
    apiKey?: string;
  };
  const workspaceId = body.workspaceId;
  if (!workspaceId) {
    return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  }

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  let apiKey = body.apiKey?.trim() ?? '';
  if (!apiKey) {
    apiKey = (await getWorkspaceCredential(admin, workspaceId, 'atlas-cloud')) ?? '';
  }
  if (!apiKey) {
    return NextResponse.json({ error: 'No Atlas Cloud API key configured' }, { status: 400 });
  }

  const result = await probeAtlasCloud(apiKey);
  return NextResponse.json(result);
}
