'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { hydrateResolvableOutputs, planExecution, validateEdges, type NodeOutputs } from '@templit/engine';
import {
  buildJobMetaFromNodeParams,
  EMPTY_WORKFLOW,
  GENERATION_EXECUTION_META_KEY,
  isPersistableNodeOutput,
  mergeExecutionMeta,
  NodeType,
  normalizeWorkflowDocument,
  parseWorkflowDocument,
  readAtlasDryRunPreview,
  readExecutionMetaFromOutput,
  validateWorkflowForPublish,
  type WorkflowDocument,
} from '@templit/schema';
import FlowCanvas, { type FlowCanvasHandle } from '@/components/canvas/FlowCanvas';
import type { NodeCatalogItem } from '@/lib/flow/nodeCatalog';
import type { NodeRunState } from '@/components/canvas/context';
import StatusToast, { type StatusKind } from '@/components/StatusToast';
import { apiFetch, getSessionSafe, getSupabase } from '@/lib/supabase/client';
import {
  fetchRunSnapshot,
  fetchWorkflowRunsToResume,
  TERMINAL_RUN_STATUSES,
  trackRun,
  type RunSnapshot,
} from '@/lib/runs';
import { isAbandonedRun, reconcileWorkflowRuns } from '@/lib/reconcileRuns';

interface PublishedWorkflow {
  versionId: string;
  version: number;
  name: string;
  iface: unknown;
}

type RunTerminalStatus = 'succeeded' | 'failed' | 'canceled';

function readBatchCount(doc: WorkflowDocument, targets?: string[]): number {
  if (!targets || targets.length !== 1) return 1;
  const node = doc.nodes.find((n) => n.id === targets[0]);
  if (!node) return 1;
  const raw = node.params.batchCount;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(8, Math.trunc(n)));
}

export default function WorkflowEditorPage() {
  const params = useParams<{ id: string }>();
  const workflowId = params.id;
  const router = useRouter();
  const canvasRef = useRef<FlowCanvasHandle>(null);

  const [doc, setDoc] = useState<WorkflowDocument | null>(null);
  const [name, setName] = useState('');
  const [statuses, setStatuses] = useState<Record<string, NodeRunState>>({});
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<StatusKind>('info');
  const [published, setPublished] = useState<PublishedWorkflow[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [atlasDryRunEnabled, setAtlasDryRunEnabled] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [publishing, setPublishing] = useState(false);

  const notify = useCallback((text: string | null, kind: StatusKind = 'info') => {
    setMessage(text);
    setMessageKind(kind);
  }, []);

  const runCacheRef = useRef<Record<string, Record<string, unknown>>>({});
  const activeRunIdsRef = useRef(new Set<string>());
  const trackStopByRunRef = useRef(new Map<string, () => void>());
  /** Prevents duplicate history entries when Realtime + polling fire the same succeeded snapshot. */
  const appendedGenerationsRef = useRef<Set<string>>(new Set());
  const workerWarnedRunsRef = useRef(new Set<string>());
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameRef = useRef(name);
  nameRef.current = name;

  const persistDraft = useCallback(
    async (doc: WorkflowDocument, opts?: { quiet?: boolean }) => {
      setSaveState('saving');
      const supabase = getSupabase();
      const { error } = await supabase
        .from('workflows')
        .update({ name: nameRef.current, draft_document: doc })
        .eq('id', workflowId);
      if (error) {
        setSaveState('idle');
        if (!opts?.quiet) notify(`Save failed: ${error.message}`, 'error');
        return false;
      }
      setSaveState('saved');
      if (!opts?.quiet) notify('Saved', 'success');
      return true;
    },
    [workflowId, notify],
  );

  const scheduleAutosave = useCallback(
    (doc: WorkflowDocument) => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        void persistDraft(doc, { quiet: true });
      }, 400);
    },
    [persistDraft],
  );

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const loadPublished = useCallback(async () => {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('workflow_versions')
      .select('id, version, interface, workflow_id, workflows(name)')
      .neq('workflow_id', workflowId)
      .order('version', { ascending: false });

    const latestByWorkflow = new Map<string, PublishedWorkflow>();
    for (const row of (data ?? []) as unknown as Array<{
      id: string;
      version: number;
      interface: unknown;
      workflow_id: string;
      workflows: { name: string } | null;
    }>) {
      if (!latestByWorkflow.has(row.workflow_id)) {
        latestByWorkflow.set(row.workflow_id, {
          versionId: row.id,
          version: row.version,
          name: row.workflows?.name ?? 'Workflow',
          iface: row.interface,
        });
      }
    }
    setPublished([...latestByWorkflow.values()]);
  }, [workflowId]);

  useEffect(() => {
    const load = async () => {
      const session = await getSessionSafe();
      if (!session) {
        router.replace('/login');
        return;
      }
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('workflows')
        .select('name, draft_document, workspace_id')
        .eq('id', workflowId)
        .maybeSingle();
      if (error || !data) {
        notify('Workflow not found', 'error');
        return;
      }
      setName(data.name);
      setWorkspaceId(data.workspace_id);
      try {
        setDoc(parseWorkflowDocument(data.draft_document));
      } catch {
        setDoc(EMPTY_WORKFLOW);
      }
    };
    void load();
    void loadPublished();
    return () => {
      for (const stop of trackStopByRunRef.current.values()) stop();
      trackStopByRunRef.current.clear();
      activeRunIdsRef.current.clear();
    };
  }, [workflowId, router, notify, loadPublished]);

  useEffect(() => {
    if (!workspaceId) return;
    void apiFetch(`/api/workspace-prefs?workspaceId=${workspaceId}`)
      .then((res) => (res.ok ? res.json() : { atlasDryRun: false }))
      .then((data: { atlasDryRun?: boolean }) => setAtlasDryRunEnabled(data.atlasDryRun === true))
      .catch(() => setAtlasDryRunEnabled(false));
  }, [workspaceId]);

  const applyRunSnapshot = useCallback(
    (runId: string, { run, nodeRuns }: RunSnapshot) => {
      let effectiveRun = run;
      let effectiveNodeRuns = nodeRuns;

      if (!TERMINAL_RUN_STATUSES.has(effectiveRun.status) && isAbandonedRun(effectiveRun, effectiveNodeRuns)) {
        effectiveRun = {
          ...run,
          status: 'failed',
          error: run.error ?? 'Run timed out',
        };
        effectiveNodeRuns = nodeRuns.map((nr) =>
          nr.status === 'pending' || nr.status === 'running'
            ? { ...nr, status: 'failed' as const, error: nr.error ?? 'Run timed out' }
            : nr,
        );
      }

      if (
        effectiveRun.status === 'queued' &&
        !workerWarnedRunsRef.current.has(runId) &&
        Date.now() - new Date(effectiveRun.created_at).getTime() > 5000
      ) {
        workerWarnedRunsRef.current.add(runId);
        notify(
          'Waiting for worker — start it with npm run dev:worker (or npm run dev for both web + worker)',
          'info',
        );
      }

      for (const nr of effectiveNodeRuns) {
        if (nr.status !== 'succeeded' || !nr.output) continue;
        const out = nr.output as Record<string, unknown>;
        if (!isPersistableNodeOutput(out)) continue;

        const execution = readExecutionMetaFromOutput(out);
        const { [GENERATION_EXECUTION_META_KEY]: _ignored, ...persistableOut } = out;

        const dedupeKey = `${runId}:${nr.node_id}`;
        if (appendedGenerationsRef.current.has(dedupeKey)) continue;
        appendedGenerationsRef.current.add(dedupeKey);

        runCacheRef.current[nr.node_id] = persistableOut;

        const doc = canvasRef.current?.getDoc();
        const node = doc?.nodes.find((n) => n.id === nr.node_id);
        const meta = node
          ? (() => {
              const base = mergeExecutionMeta(
                buildJobMetaFromNodeParams(nr.node_id, node.type, node.params, {
                  id: runId,
                  created_at: run.created_at,
                  started_at: run.started_at,
                }, doc),
                execution,
              );
              const dryRun = readAtlasDryRunPreview(persistableOut);
              if (!dryRun) return base;
              return {
                ...base,
                dryRun: true,
                atlasRequest: {
                  api: dryRun.api,
                  endpoint: dryRun.endpoint,
                  model: dryRun.model,
                  body: dryRun.body,
                },
              };
            })()
          : mergeExecutionMeta(
              {
                origin: 'generation' as const,
                runId,
                nodeId: nr.node_id,
                runCreatedAt: run.created_at,
                runStartedAt: run.started_at ?? undefined,
              },
              execution,
            );

        canvasRef.current?.appendGeneration(nr.node_id, persistableOut, meta);
      }

      setStatuses((prev) => {
        const next = { ...prev };
        for (const nr of effectiveNodeRuns) {
          const cur = prev[nr.node_id];
          if (cur?.status === 'running' && nr.status === 'pending') continue;
          next[nr.node_id] = {
            status: nr.status,
            output: nr.output ?? undefined,
            error: nr.error ?? undefined,
          };
        }
        return next;
      });

      if (TERMINAL_RUN_STATUSES.has(effectiveRun.status)) {
        trackStopByRunRef.current.get(runId)?.();
        trackStopByRunRef.current.delete(runId);
        activeRunIdsRef.current.delete(runId);
        if (activeRunIdsRef.current.size === 0) setRunning(false);

        if (effectiveRun.status === 'succeeded') {
          const currentDoc = canvasRef.current?.getDoc();
          if (currentDoc) scheduleAutosave(currentDoc);
        }
      }
    },
    [scheduleAutosave, notify],
  );

  const startTrackingRun = useCallback(
    (runId: string) => {
      if (trackStopByRunRef.current.has(runId)) return;
      activeRunIdsRef.current.add(runId);
      setRunning(true);

      const stop = trackRun(runId, (snapshot) => applyRunSnapshot(runId, snapshot));
      trackStopByRunRef.current.set(runId, stop);
    },
    [applyRunSnapshot],
  );

  useEffect(() => {
    if (!doc) return;

    let cancelled = false;

    void (async () => {
      await reconcileWorkflowRuns(workflowId);

      const runIds = await fetchWorkflowRunsToResume(workflowId);
      if (cancelled || runIds.length === 0) return;

      for (const runId of runIds) {
        const snapshot = await fetchRunSnapshot(runId);
        if (cancelled || !snapshot) continue;

        if (
          TERMINAL_RUN_STATUSES.has(snapshot.run.status) ||
          isAbandonedRun(snapshot.run, snapshot.nodeRuns)
        ) {
          applyRunSnapshot(runId, snapshot);
          continue;
        }

        startTrackingRun(runId);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [workflowId, doc, startTrackingRun, applyRunSnapshot]);

  const save = useCallback(async () => {
    const current = canvasRef.current?.getDoc();
    if (!current) return;
    await persistDraft(current);
  }, [persistDraft]);

  const run = useCallback(
    async (targets?: string[]) => {
      canvasRef.current?.flushPromptEditors();
      const startDoc = canvasRef.current?.getDoc();
      if (!startDoc) return;
      notify(null);

      const batch = readBatchCount(startDoc, targets);
      let completed = 0;

      for (let i = 0; i < batch; i++) {
        const current = canvasRef.current?.getDoc() ?? startDoc;

        const resolvedCache: Record<string, NodeOutputs> = {
          ...(runCacheRef.current as Record<string, NodeOutputs>),
        };
        hydrateResolvableOutputs(current, resolvedCache);
        const plan = planExecution(current, {
          targets,
          cachedOutputs: resolvedCache,
        });
        if (plan.blocked.length > 0) {
          const first = plan.blocked[0];
          notify(
            first.reason === 'missing-connection'
              ? `Blocked: "${first.portLabel}" on ${first.nodeId} has no connection`
              : `Blocked: run upstream node ${first.upstreamNodeId} first ("${first.portLabel}" on ${first.nodeId})`,
            'error',
          );
          return;
        }
        if (plan.order.length === 0) {
          notify('Nothing to run', 'error');
          return;
        }

        setRunning(true);
        setStatuses((prev) => {
          const next = { ...prev };
          for (const id of plan.order) next[id] = { status: 'pending' };
          return next;
        });

        const res = await apiFetch('/api/runs', {
          method: 'POST',
          body: JSON.stringify({
            workflowId,
            document: current,
            targets,
            cachedOutputs: resolvedCache,
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({ error: 'Run failed to start' }));
          notify(data.error ?? 'Run failed to start', 'error');
          setRunning(false);
          return;
        }

        const { runId } = (await res.json()) as { runId: string };

        const outcome = await new Promise<{ status: RunTerminalStatus; error?: string }>((resolve) => {
          const stop = trackStopByRunRef.current.get(runId);
          if (stop) {
            trackStopByRunRef.current.delete(runId);
            stop();
          }
          activeRunIdsRef.current.add(runId);

          const stopTracking = trackRun(runId, (snapshot) => {
            applyRunSnapshot(runId, snapshot);
            if (TERMINAL_RUN_STATUSES.has(snapshot.run.status)) {
              trackStopByRunRef.current.delete(runId);
              resolve({ status: snapshot.run.status as RunTerminalStatus, error: snapshot.run.error ?? undefined });
            }
          });
          trackStopByRunRef.current.set(runId, stopTracking);
        });

        if (outcome.status === 'failed') {
          notify(outcome.error ?? 'Run failed', 'error');
          break;
        }
        if (outcome.status === 'canceled') break;

        completed += 1;
      }

      if (completed === 0) return;

      if (batch > 1) {
        notify(`${completed} generation${completed === 1 ? '' : 's'} complete`, 'success');
      } else {
        notify('Run complete', 'success');
      }
      const doc = canvasRef.current?.getDoc();
      if (doc) scheduleAutosave(doc);
    },
    [workflowId, notify, scheduleAutosave],
  );

  const publish = useCallback(async () => {
    const raw = canvasRef.current?.getDoc();
    if (!raw) return;

    const current = normalizeWorkflowDocument(raw);

    const issues = validateWorkflowForPublish(current);
    if (issues.length > 0) {
      notify(issues[0]?.message ?? 'Wire workflow inputs and outputs before publishing', 'error');
      return;
    }

    const edgeIssues = validateEdges(current);
    if (edgeIssues.length > 0) {
      notify(edgeIssues[0]?.reason ?? 'Cannot publish with invalid connections', 'error');
      return;
    }

    setPublishing(true);
    await save();
    const res = await apiFetch(`/api/workflows/${workflowId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ document: current }),
    });
    const data = await res.json().catch(() => ({}));
    notify(
      res.ok ? `Published v${data.version}` : (data.error ?? 'Publish failed'),
      res.ok ? 'success' : 'error',
    );
    if (res.ok) {
      void loadPublished();
    }
    setPublishing(false);
  }, [save, workflowId, notify, loadPublished]);

  const nestedCatalogItems: NodeCatalogItem[] = useMemo(
    () =>
      published.map((wf) => ({
        id: `nested-${wf.versionId}`,
        type: NodeType.Subworkflow,
        label: wf.name,
        description: `Nested workflow · v${wf.version}`,
        category: 'nested' as const,
        defaultParams: {
          workflowVersionId: wf.versionId,
          version: wf.version,
          name: wf.name,
          interface: wf.iface,
        },
      })),
    [published],
  );

  if (!doc) {
    return (
      <main className="flex h-screen items-center justify-center text-sm text-ink-dim">
        {message ?? 'Loading…'}
      </main>
    );
  }

  return (
    <main className="flex h-screen flex-col">
      <header className="z-10 flex items-center gap-3 border-b border-line bg-panel px-4 py-2.5">
        <Link href="/workflows" className="text-sm text-ink-dim transition-colors hover:text-ink">
          ←
        </Link>
        <input
          className="w-56 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium
            focus:border-line focus:outline-none"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void save()}
        />

        <p className="ml-2 hidden text-xs text-ink-dim sm:block">
          Right-click to add nodes · drag image, video, or audio onto canvas · drag a wire to empty space to filter by type
          {saveState === 'saving' && ' · Saving…'}
          {saveState === 'saved' && ' · Saved'}
        </p>

        <div className="ml-auto flex items-center gap-2">
          <button className="btn px-3 py-1.5 text-xs" onClick={() => void save()}>
            Save
          </button>
          <button
            className="btn px-3 py-1.5 text-xs"
            disabled={running}
            onClick={() => {
              const selected = canvasRef.current?.getSelectedNodeIds() ?? [];
              if (selected.length === 0) {
                notify('Select one or more nodes first', 'error');
                return;
              }
              void run(selected);
            }}
          >
            Run selection
          </button>
          <button className="btn btn-primary px-3 py-1.5 text-xs" disabled={running} onClick={() => void run()}>
            {running ? 'Running…' : 'Run workflow'}
          </button>
          <button className="btn px-3 py-1.5 text-xs" disabled={publishing} onClick={() => void publish()}>
            {publishing ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <FlowCanvas
          ref={canvasRef}
          initialDoc={doc}
          workspaceId={workspaceId}
          atlasDryRunEnabled={atlasDryRunEnabled}
          statuses={statuses}
          running={running}
          onRunNodes={(ids) => void run(ids)}
          onDocumentChange={(next) => {
            scheduleAutosave(next);
          }}
          onNotify={notify}
          extraCatalogItems={nestedCatalogItems}
          onCatalogOpen={() => void loadPublished()}
        />
      </div>

      <StatusToast message={message} kind={messageKind} onDismiss={() => notify(null)} />
    </main>
  );
}
