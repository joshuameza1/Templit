'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setError(error.message);
    else router.push('/workflows');
  };

  const signUp = async () => {
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase().auth.signUp({ email, password });
    setBusy(false);
    if (error) {
      setError(error.message);
    } else if (data.session) {
      router.push('/workflows');
    } else {
      setNotice('Check your email to confirm your account, then sign in.');
    }
  };

  const signInWithGoogle = async () => {
    setError(null);
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="panel w-full max-w-sm p-8">
        <h1 className="text-2xl font-semibold">Templit</h1>
        <p className="mt-1 text-sm text-ink-dim">
          Node canvas for post-production AI pipelines.
        </p>

        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void signIn();
          }}
        >
          <input
            className="input"
            type="email"
            placeholder="you@studio.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />

          {error && <p className="text-sm text-red-400">{error}</p>}
          {notice && <p className="text-sm text-emerald-400">{notice}</p>}

          <div className="flex gap-2 pt-1">
            <button type="submit" className="btn btn-primary flex-1 justify-center" disabled={busy}>
              Sign in
            </button>
            <button
              type="button"
              className="btn flex-1 justify-center"
              disabled={busy}
              onClick={() => void signUp()}
            >
              Sign up
            </button>
          </div>
        </form>

        <div className="mt-4 border-t border-line pt-4">
          <button className="btn w-full justify-center" onClick={() => void signInWithGoogle()}>
            Continue with Google
          </button>
        </div>
      </div>
    </main>
  );
}
