import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

/** Service-role client for API routes. Bypasses RLS — every route must check roles itself. */
export function getAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function getUserFromRequest(req: Request): Promise<User | null> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  const { data, error } = await getAdminClient().auth.getUser(token);
  if (error) return null;
  return data.user;
}

export type WorkspaceRole = 'admin' | 'editor' | 'viewer';

export async function getWorkspaceRole(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  const { data } = await admin
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle();
  return (data?.role as WorkspaceRole) ?? null;
}
