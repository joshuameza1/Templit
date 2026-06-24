import { NextResponse } from 'next/server';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';
import {
  listWorkspaceCatalogAssets,
  type AssetCatalogCategory,
} from '@/lib/assets/catalog';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const workspaceId = url.searchParams.get('workspaceId');
  const category = url.searchParams.get('category') as AssetCatalogCategory | null;

  if (!workspaceId) {
    return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  }
  if (category && category !== 'uploads' && category !== 'generations') {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 });
  }

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  try {
    const assets = await listWorkspaceCatalogAssets(admin, workspaceId, category ?? undefined);
    return NextResponse.json({ assets });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list assets';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
