import { NextResponse } from 'next/server';
import { encryptSecret, lastFour } from '@templit/crypto';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const KNOWN_PROVIDERS = new Set(['atlas-cloud']);

/** Legacy / internal — hide from Settings and reject new saves. */
const DEPRECATED_PROVIDERS = new Set(['google-gemini']);

/** Stored in the vault but not user-managed secrets (e.g. cached scan results). */
const INTERNAL_PROVIDERS = new Set(['comfyui-llm-scan', 'comfyui-model-scan', 'workspace-prefs']);

export async function GET(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const workspaceId = new URL(req.url).searchParams.get('workspaceId');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });

  const { data, error } = await admin
    .from('provider_credentials')
    .select('provider, last4')
    .eq('workspace_id', workspaceId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const credentials = (data ?? []).filter(
    (row) => !INTERNAL_PROVIDERS.has(row.provider) && !DEPRECATED_PROVIDERS.has(row.provider),
  );
  return NextResponse.json({ credentials });
}

export async function POST(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { workspaceId?: string; provider?: string; key?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { workspaceId, provider, key } = body;
  if (!workspaceId || !provider || !key?.trim()) {
    return NextResponse.json({ error: 'workspaceId, provider and key are required' }, { status: 400 });
  }
  if (!KNOWN_PROVIDERS.has(provider) || DEPRECATED_PROVIDERS.has(provider)) {
    return NextResponse.json({ error: `Unknown provider "${provider}"` }, { status: 400 });
  }

  // Workspace keys are Admin-managed (locked decision).
  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (role !== 'admin') {
    return NextResponse.json({ error: 'Only workspace Admins can manage API keys' }, { status: 403 });
  }

  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!masterKey) {
    return NextResponse.json({ error: 'CREDENTIALS_ENCRYPTION_KEY is not configured on the server' }, { status: 500 });
  }

  const trimmed = key.trim();
  const { error } = await admin.from('provider_credentials').upsert(
    {
      workspace_id: workspaceId,
      provider,
      ciphertext: encryptSecret(trimmed, masterKey),
      last4: lastFour(trimmed),
      created_by: user.id,
    },
    { onConflict: 'workspace_id,provider' },
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
