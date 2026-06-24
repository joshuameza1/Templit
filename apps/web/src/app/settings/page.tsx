'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, getSessionSafe, getSupabase } from '@/lib/supabase/client';
import { HiggsfieldElementsSettings } from '@/components/settings/HiggsfieldElementsSettings';

const API_PROVIDERS = [{ id: 'atlas-cloud', label: 'Atlas Cloud' }];

interface CredentialRow {
  provider: string;
  last4: string;
}

export default function SettingsPage() {
  const router = useRouter();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<CredentialRow[]>([]);
  const [keyInput, setKeyInput] = useState('');
  const [provider, setProvider] = useState(API_PROVIDERS[0].id);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hfProbe, setHfProbe] = useState<string | null>(null);
  const [hfBusy, setHfBusy] = useState(false);
  const [atlasDryRun, setAtlasDryRun] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);

  useEffect(() => {
    const load = async () => {
      const session = await getSessionSafe();
      if (!session) {
        router.replace('/login');
        return;
      }
      const supabase = getSupabase();
      const { data: members } = await supabase
        .from('workspace_members')
        .select('workspace_id, role, workspaces(name)');
      const first = (members ?? [])[0] as unknown as
        | { workspace_id: string; role: string; workspaces: { name: string } | null }
        | undefined;
      if (!first) return;
      setWorkspaceId(first.workspace_id);
      setWorkspaceName(first.workspaces?.name ?? 'Workspace');
      setRole(first.role);
      await refreshCredentials(first.workspace_id);
      const prefsRes = await apiFetch(`/api/workspace-prefs?workspaceId=${first.workspace_id}`);
      if (prefsRes.ok) {
        const prefs = (await prefsRes.json()) as { atlasDryRun?: boolean };
        setAtlasDryRun(prefs.atlasDryRun === true);
      }
    };
    void load();
  }, [router]);

  const refreshCredentials = async (ws: string) => {
    const res = await apiFetch(`/api/credentials?workspaceId=${ws}`);
    if (res.ok) {
      const data = (await res.json()) as { credentials: CredentialRow[] };
      setCredentials(data.credentials);
    }
  };

  const saveAtlasDryRun = async (enabled: boolean) => {
    if (!workspaceId) return;
    setPrefsBusy(true);
    setMessage(null);
    const res = await apiFetch('/api/workspace-prefs', {
      method: 'PATCH',
      body: JSON.stringify({ workspaceId, atlasDryRun: enabled }),
    });
    setPrefsBusy(false);
    if (res.ok) {
      setAtlasDryRun(enabled);
      setMessage(
        enabled
          ? 'Atlas dry run enabled — API nodes will preview requests without billing.'
          : 'Atlas dry run disabled — API nodes will call Atlas Cloud normally.',
      );
    } else {
      const data = await res.json().catch(() => ({ error: 'Failed to save preference' }));
      setMessage(data.error ?? 'Failed to save preference');
    }
  };

  const saveKey = async () => {
    if (!workspaceId || !keyInput.trim()) return;
    setBusy(true);
    setMessage(null);
    const res = await apiFetch('/api/credentials', {
      method: 'POST',
      body: JSON.stringify({ workspaceId, provider, key: keyInput.trim() }),
    });
    setBusy(false);
    if (res.ok) {
      setKeyInput('');
      setMessage('Key saved. It is encrypted at rest and never sent to the browser again.');
      await refreshCredentials(workspaceId);
    } else {
      const data = await res.json().catch(() => ({ error: 'Failed to save key' }));
      setMessage(data.error ?? 'Failed to save key');
    }
  };

  const testHiggsfield = async () => {
    if (!workspaceId) return;
    setHfBusy(true);
    setHfProbe(null);
    const res = await apiFetch('/api/higgsfield/probe', {
      method: 'POST',
      body: JSON.stringify({ workspaceId }),
    });
    setHfBusy(false);
    const data = (await res.json().catch(() => ({ error: 'Probe failed' }))) as {
      ok?: boolean;
      error?: string;
    };
    if (data.ok) {
      setHfProbe('Higgsfield CLI authenticated on this server.');
    } else {
      setHfProbe(data.error ?? 'Not authenticated');
    }
  };

  return (
    <main className="mx-auto max-w-2xl p-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Settings</h1>
          <p className="mt-1 text-sm text-ink-dim">
            {workspaceName} {role ? `· ${role}` : ''}
          </p>
        </div>
        <Link href="/workflows" className="btn">
          Back to workflows
        </Link>
      </header>

      <section className="panel mt-8 p-6">
        <h2 className="font-medium">Workspace API keys</h2>
        <p className="mt-1 text-sm text-ink-dim">
          Keys are configured once per workspace by an Admin, encrypted with AES-256-GCM, and only
          decrypted inside the execution worker. Atlas Cloud charges your account wallet per use.
        </p>

        <div className="mt-4 space-y-2">
          {credentials.length === 0 && (
            <p className="text-sm text-ink-dim">No keys configured yet.</p>
          )}
          {credentials.map((c) => (
            <div key={c.provider} className="flex items-center justify-between rounded-lg border border-line bg-card px-3 py-2 text-sm">
              <span>
                {API_PROVIDERS.find((p) => p.id === c.provider)?.label ?? c.provider}
              </span>
              <span className="font-mono text-ink-dim">••••{c.last4}</span>
            </div>
          ))}
        </div>

        {role === 'admin' && (
          <div className="mt-6 space-y-3 border-t border-line pt-5">
            <select className="input" value={provider} onChange={(e) => setProvider(e.target.value)}>
              {API_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              className="input font-mono"
              type="password"
              placeholder="Paste API key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
            />
            <button className="btn btn-primary" disabled={busy || !keyInput.trim()} onClick={() => void saveKey()}>
              Save key
            </button>
            {message && <p className="text-sm text-ink-dim">{message}</p>}
          </div>
        )}
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="font-medium">Higgsfield</h2>
        <p className="mt-1 text-sm text-ink-dim">
          Image Generator can use{' '}
          <a
            href="https://higgsfield.ai/cli?tab=cursor"
            className="text-ink underline underline-offset-2"
            target="_blank"
            rel="noreferrer"
          >
            Higgsfield
          </a>{' '}
          models via the CLI installed on the host running this app. On your deployment, install{' '}
          <code className="text-ink">npm install -g @higgsfield/cli</code> and run{' '}
          <code className="text-ink">higgsfield auth login</code> once.
        </p>
        <div className="mt-4">
          <button className="btn" disabled={hfBusy || !workspaceId} onClick={() => void testHiggsfield()}>
            Test Higgsfield auth
          </button>
          {hfProbe && <p className="mt-2 text-sm text-ink-dim">{hfProbe}</p>}
        </div>
      </section>

      <HiggsfieldElementsSettings workspaceId={workspaceId} isAdmin={role === 'admin'} />

      <section className="panel mt-6 p-6">
        <h2 className="font-medium">Developer</h2>
        <p className="mt-1 text-sm text-ink-dim">
          Test Atlas Cloud integrations without sending real API requests or incurring charges.
          Applies to Assistant, Image Generator, and Video Generator nodes in API mode.
        </p>

        {role === 'admin' ? (
          <label className="mt-4 flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={atlasDryRun}
              disabled={prefsBusy || !workspaceId}
              onChange={(e) => void saveAtlasDryRun(e.target.checked)}
            />
            <span className="text-sm">
              <span className="font-medium">Atlas dry run</span>
              <span className="mt-1 block text-ink-dim">
                When enabled, runs show the JSON request body and target model instead of calling
                Atlas.
              </span>
            </span>
          </label>
        ) : (
          <p className="mt-4 text-sm text-ink-dim">
            Atlas dry run is {atlasDryRun ? 'enabled' : 'disabled'} for this workspace.
          </p>
        )}
      </section>
    </main>
  );
}
