import { NextResponse } from 'next/server';
import { decryptSecret, encryptSecret } from '@templit/crypto';
import {
  parseWorkspacePrefs,
  serializeWorkspacePrefs,
  WORKSPACE_PREFS_PROVIDER,
} from '@templit/schema';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const workspaceId = new URL(req.url).searchParams.get('workspaceId');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  const { data } = await admin
    .from('provider_credentials')
    .select('ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', WORKSPACE_PREFS_PROVIDER)
    .maybeSingle();

  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!data?.ciphertext || !masterKey) {
    return NextResponse.json({ atlasDryRun: false });
  }

  try {
    const prefs = parseWorkspacePrefs(decryptSecret(data.ciphertext, masterKey));
    return NextResponse.json({ atlasDryRun: prefs.atlasDryRun === true });
  } catch {
    return NextResponse.json({ atlasDryRun: false });
  }
}

export async function PATCH(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { workspaceId?: string; atlasDryRun?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { workspaceId, atlasDryRun } = body;
  if (!workspaceId || typeof atlasDryRun !== 'boolean') {
    return NextResponse.json({ error: 'workspaceId and atlasDryRun (boolean) are required' }, { status: 400 });
  }

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (role !== 'admin') {
    return NextResponse.json({ error: 'Only workspace Admins can change workspace preferences' }, { status: 403 });
  }

  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!masterKey) {
    return NextResponse.json({ error: 'CREDENTIALS_ENCRYPTION_KEY is not configured on the server' }, { status: 500 });
  }

  const { data: existing } = await admin
    .from('provider_credentials')
    .select('ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', WORKSPACE_PREFS_PROVIDER)
    .maybeSingle();

  const current = existing?.ciphertext
    ? parseWorkspacePrefs(decryptSecret(existing.ciphertext, masterKey))
    : {};

  const next = serializeWorkspacePrefs({ ...current, atlasDryRun });
  const { error } = await admin.from('provider_credentials').upsert(
    {
      workspace_id: workspaceId,
      provider: WORKSPACE_PREFS_PROVIDER,
      ciphertext: encryptSecret(next, masterKey),
      last4: atlasDryRun ? 'dry1' : 'dry0',
      created_by: user.id,
    },
    { onConflict: 'workspace_id,provider' },
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, atlasDryRun });
}
