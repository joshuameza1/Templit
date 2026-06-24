import { NextResponse } from 'next/server';
import { decryptSecret, encryptSecret } from '@templit/crypto';
import type { HiggsfieldElementRecord, WorkspacePrefs } from '@templit/schema';
import {
  parseWorkspacePrefs,
  serializeWorkspacePrefs,
  WORKSPACE_PREFS_PROVIDER,
} from '@templit/schema';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

async function readPrefs(workspaceId: string): Promise<{ prefs: WorkspacePrefs; masterKey: string | null }> {
  const admin = getAdminClient();
  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!masterKey) return { prefs: {}, masterKey: null };

  const { data } = await admin
    .from('provider_credentials')
    .select('ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', WORKSPACE_PREFS_PROVIDER)
    .maybeSingle();

  if (!data?.ciphertext) return { prefs: {}, masterKey };

  try {
    return { prefs: parseWorkspacePrefs(decryptSecret(data.ciphertext, masterKey)), masterKey };
  } catch {
    return { prefs: {}, masterKey };
  }
}

async function writePrefs(
  workspaceId: string,
  userId: string,
  prefs: WorkspacePrefs,
) {
  const admin = getAdminClient();
  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!masterKey) {
    return NextResponse.json(
      { error: 'CREDENTIALS_ENCRYPTION_KEY is not configured on the server' },
      { status: 500 },
    );
  }

  const payload = serializeWorkspacePrefs(prefs);
  const { error } = await admin.from('provider_credentials').upsert(
    {
      workspace_id: workspaceId,
      provider: WORKSPACE_PREFS_PROVIDER,
      ciphertext: encryptSecret(payload, masterKey),
      last4: 'pref',
      created_by: userId,
    },
    { onConflict: 'workspace_id,provider' },
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return null;
}

function normalizeElements(raw: unknown): HiggsfieldElementRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is HiggsfieldElementRecord =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as HiggsfieldElementRecord).id === 'string' &&
        typeof (item as HiggsfieldElementRecord).label === 'string',
    )
    .slice(0, 80);
}

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const workspaceId = new URL(req.url).searchParams.get('workspaceId');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });

  const admin = getAdminClient();
  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  const { prefs } = await readPrefs(workspaceId);
  return NextResponse.json({ elements: prefs.higgsfieldElements ?? [] });
}

export async function PUT(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { workspaceId?: string; elements?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const workspaceId = body.workspaceId?.trim();
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });

  const admin = getAdminClient();
  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (role !== 'admin') {
    return NextResponse.json({ error: 'Only workspace Admins can manage Higgsfield elements' }, { status: 403 });
  }

  const elements = normalizeElements(body.elements);
  const { prefs } = await readPrefs(workspaceId);
  const writeError = await writePrefs(workspaceId, user.id, { ...prefs, higgsfieldElements: elements });
  if (writeError) return writeError;

  return NextResponse.json({ ok: true, elements });
}
