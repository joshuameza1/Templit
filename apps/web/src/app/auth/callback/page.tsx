'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';

export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const run = async () => {
      const supabase = getSupabase();
      const url = new URL(window.location.href);
      const code = url.searchParams.get('code');
      if (code) {
        await supabase.auth.exchangeCodeForSession(code).catch(() => null);
      }
      // Implicit-flow tokens in the URL hash are handled automatically
      // by supabase-js (detectSessionInUrl).
      router.replace('/workflows');
    };
    void run();
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center">
      <p className="text-sm text-ink-dim">Signing you in…</p>
    </main>
  );
}
