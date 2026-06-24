import { NextResponse } from 'next/server';
import { probeHiggsfieldAuth } from '@templit/higgsfield';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { workspaceId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { workspaceId } = body;
  if (!workspaceId) {
    return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  }

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  const result = await probeHiggsfieldAuth();
  return NextResponse.json(result);
}
