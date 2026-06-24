import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptSecret } from '@templit/crypto';
import { parseWorkspacePrefs, WORKSPACE_PREFS_PROVIDER } from '@templit/schema';

export async function loadWorkspacePrefs(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<{ atlasDryRun: boolean }> {
  const { data } = await supabase
    .from('provider_credentials')
    .select('ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', WORKSPACE_PREFS_PROVIDER)
    .maybeSingle();

  if (!data?.ciphertext) return { atlasDryRun: false };

  const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!masterKey) return { atlasDryRun: false };

  try {
    const json = decryptSecret(data.ciphertext, masterKey);
    return { atlasDryRun: parseWorkspacePrefs(json).atlasDryRun === true };
  } catch {
    return { atlasDryRun: false };
  }
}
