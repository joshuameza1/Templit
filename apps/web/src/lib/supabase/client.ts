'use client';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

function isAuthNetworkError(err: unknown): boolean {
  if (!(err instanceof TypeError)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed');
}

/**
 * Browser Supabase client. Only call inside effects/handlers (never during
 * server prerender) so missing env vars surface as clear runtime errors.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    if (typeof window === 'undefined') {
      // Prerender safety: return a throwaway client; real one is created in the browser.
      return createClient('http://placeholder.invalid', 'placeholder-anon-key', {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    throw new Error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set (apps/web/.env.local)');
  }

  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

/** Read session from storage without surfacing network errors as unhandled rejections. */
export async function getSessionSafe(): Promise<Session | null> {
  try {
    const { data, error } = await getSupabase().auth.getSession();
    if (error) {
      console.warn('Supabase getSession:', error.message);
      return null;
    }
    return data.session;
  } catch (err) {
    if (isAuthNetworkError(err)) {
      console.warn('Supabase auth unreachable — check network or ad blockers');
      return null;
    }
    throw err;
  }
}

export async function getAccessToken(): Promise<string | null> {
  const session = await getSessionSafe();
  return session?.access_token ?? null;
}

/** Authenticated fetch to our API routes (Bearer token from the Supabase session). */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  return fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
}
