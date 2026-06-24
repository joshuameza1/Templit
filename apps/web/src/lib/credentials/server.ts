import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptSecret } from '@templit/crypto';

export async function getWorkspaceCredential(
  admin: SupabaseClient,
  workspaceId: string,
  provider: string,
): Promise<string | null> {
  const { data } = await admin
    .from('provider_credentials')
    .select('ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', provider)
    .maybeSingle();

  if (!data?.ciphertext) return null;

  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!masterKey) throw new Error('CREDENTIALS_ENCRYPTION_KEY is not configured on the server');

  return decryptSecret(data.ciphertext, masterKey);
}
