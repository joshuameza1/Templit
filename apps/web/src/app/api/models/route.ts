import { NextResponse } from 'next/server';
import { fetchAtlasModelEntries } from '@templit/atlascloud';
import { probeHiggsfieldAuth } from '@templit/higgsfield';
import { higgsfieldImageModelEntries, type ModelEntry } from '@templit/schema';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

type ModelKind = 'text' | 'image' | 'video';

async function loadAtlasApiModels(kind: ModelKind): Promise<ModelEntry[]> {
  try {
    return await fetchAtlasModelEntries(kind);
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const workspaceId = searchParams.get('workspaceId');
  const kind = searchParams.get('kind') as ModelKind | null;

  if (!workspaceId) {
    return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  }

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  const models: ModelEntry[] = [];

  if (!kind || kind === 'text') {
    models.push(...(await loadAtlasApiModels('text')));
  }

  const hfAuth = kind === 'image' ? await probeHiggsfieldAuth() : null;

  if (!kind || kind === 'image') {
    models.push(...(await loadAtlasApiModels('image')));
    models.push(...higgsfieldImageModelEntries());
  }

  if (!kind || kind === 'video') {
    models.push(...(await loadAtlasApiModels('video')));
  }

  return NextResponse.json({
    models,
    higgsfieldConfigured: hfAuth?.ok ?? false,
    higgsfieldError: hfAuth && !hfAuth.ok ? hfAuth.error : undefined,
  });
}
