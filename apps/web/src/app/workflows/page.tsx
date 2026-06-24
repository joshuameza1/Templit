'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EMPTY_WORKFLOW } from '@templit/schema';
import { getSessionSafe, getSupabase } from '@/lib/supabase/client';

interface WorkflowRow {
  id: string;
  name: string;
  workspace_id: string;
  updated_at: string;
}

interface MembershipRow {
  workspace_id: string;
  role: string;
  workspaces: { name: string } | null;
}

export default function WorkflowsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<WorkflowRow[]>([]);
  const [membership, setMembership] = useState<MembershipRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const session = await getSessionSafe();
      if (!session) {
        router.replace('/login');
        return;
      }
      const supabase = getSupabase();

      const [{ data: members }, { data: rows }] = await Promise.all([
        supabase.from('workspace_members').select('workspace_id, role, workspaces(name)'),
        supabase.from('workflows').select('id, name, workspace_id, updated_at').order('updated_at', { ascending: false }),
      ]);

      setMembership(((members ?? [])[0] as unknown as MembershipRow) ?? null);
      setWorkflows((rows ?? []) as WorkflowRow[]);
      setLoading(false);
    };
    void load();
  }, [router]);

  const createWorkflow = async () => {
    if (!membership) return;
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('workflows')
      .insert({
        workspace_id: membership.workspace_id,
        name: 'Untitled workflow',
        draft_document: EMPTY_WORKFLOW,
      })
      .select('id')
      .single();
    if (error) {
      alert(error.message);
      return;
    }
    router.push(`/w/${data.id}`);
  };

  const signOut = async () => {
    await getSupabase().auth.signOut();
    router.replace('/login');
  };

  return (
    <main className="mx-auto max-w-3xl p-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Workflows</h1>
          {membership && (
            <p className="mt-1 text-sm text-ink-dim">
              {membership.workspaces?.name ?? 'Workspace'} · {membership.role}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Link href="/settings" className="btn">
            Settings
          </Link>
          <button className="btn" onClick={() => void signOut()}>
            Sign out
          </button>
          <button className="btn btn-primary" onClick={() => void createWorkflow()}>
            New workflow
          </button>
        </div>
      </header>

      <section className="mt-8 space-y-2">
        {loading && <p className="text-sm text-ink-dim">Loading…</p>}
        {!loading && workflows.length === 0 && (
          <div className="panel p-8 text-center text-sm text-ink-dim">
            No workflows yet. Create one and build the caption pipeline:
            <span className="text-ink"> Frame → Assistant → Caption</span>.
          </div>
        )}
        {workflows.map((wf) => (
          <Link
            key={wf.id}
            href={`/w/${wf.id}`}
            className="panel flex items-center justify-between p-4 transition-colors hover:border-accent/40"
          >
            <span className="font-medium">{wf.name}</span>
            <span className="text-xs text-ink-dim">
              {new Date(wf.updated_at).toLocaleString()}
            </span>
          </Link>
        ))}
      </section>
    </main>
  );
}
