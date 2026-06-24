import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptSecret } from '@templit/crypto';
import {
  createBuiltinExecutors,
  executeWorkflow,
  hydrateResolvableOutputs,
  planExecution,
  ExecutionBlockedError,
  type ExecutionContext,
  type NodeOutputs,
  type NodeProgressUpdate,
  type PortValue,
} from '@templit/engine';
import { NodeType, parseWorkflowDocument } from '@templit/schema';
import { assistantExecutor } from './executors/assistant';
import { imageGeneratorExecutor } from './executors/imageGenerator';
import { videoGeneratorExecutor } from './executors/videoGenerator';
import { persistRunAsset, fetchRunAssetBytes } from './lib/assets';
import { loadWorkspacePrefs } from './workspacePrefs';

export interface RunRow {
  id: string;
  workspace_id: string;
  document: unknown;
  target: string[] | null;
  inputs: Record<string, PortValue> | null;
  cached_outputs: Record<string, NodeOutputs> | null;
}

const executors = {
  ...createBuiltinExecutors(),
  [NodeType.Assistant]: assistantExecutor,
  [NodeType.ImageGenerator]: imageGeneratorExecutor,
  [NodeType.VideoGenerator]: videoGeneratorExecutor,
};

export async function executeRun(supabase: SupabaseClient, run: RunRow): Promise<void> {
  console.log(`[run ${run.id}] starting`);

  const finish = async (status: 'succeeded' | 'failed', fields: Record<string, unknown> = {}) => {
    await supabase
      .from('runs')
      .update({ status, finished_at: new Date().toISOString(), ...fields })
      .eq('id', run.id);
  };

  let doc;
  try {
    doc = parseWorkflowDocument(run.document);
  } catch (err) {
    await finish('failed', { error: `Invalid workflow document: ${(err as Error).message}` });
    return;
  }

  const targets = run.target ?? undefined;
  const workflowInputs = (run.inputs ?? {}) as Record<string, import('@templit/engine').PortValue>;
  const cachedOutputs = { ...(run.cached_outputs ?? {}) };
  hydrateResolvableOutputs(doc, cachedOutputs, workflowInputs);

  // Plan first so we can hard-block before any node executes.
  const plan = planExecution(doc, {
    targets,
    cachedOutputs,
    workflowInputs,
  });
  if (plan.blocked.length > 0) {
    await finish('failed', {
      error:
        'Blocked — missing required inputs: ' +
        plan.blocked.map((b) => `${b.nodeId}.${b.portLabel} (${b.reason})`).join('; '),
    });
    return;
  }

  // Seed node_runs rows so the canvas can show pending state immediately.
  if (plan.order.length > 0) {
    await supabase.from('node_runs').upsert(
      plan.order.map((nodeId) => ({ run_id: run.id, node_id: nodeId, status: 'pending' })),
      { onConflict: 'run_id,node_id' },
    );
  }

  const updateNodeRun = async (nodeId: string, fields: Record<string, unknown>) => {
    await supabase.from('node_runs').update(fields).eq('run_id', run.id).eq('node_id', nodeId);
  };

  const updateNodeRunProgress = async (nodeId: string, progress: NodeProgressUpdate) => {
    const { data } = await supabase
      .from('node_runs')
      .select('output')
      .eq('run_id', run.id)
      .eq('node_id', nodeId)
      .eq('status', 'running')
      .maybeSingle();
    if (!data) return;

    const base =
      data.output && typeof data.output === 'object' && !Array.isArray(data.output)
        ? (data.output as Record<string, unknown>)
        : {};
    await supabase
      .from('node_runs')
      .update({ output: { ...base, _progress: progress } })
      .eq('run_id', run.id)
      .eq('node_id', nodeId)
      .eq('status', 'running');
  };

  const credentialCache = new Map<string, string | null>();
  const workspacePrefs = await loadWorkspacePrefs(supabase, run.workspace_id);

  const ctx: ExecutionContext = {
    workflowInputs: run.inputs ?? {},
    atlasDryRun: workspacePrefs.atlasDryRun,

    async getCredential(provider: string): Promise<string | null> {
      if (credentialCache.has(provider)) return credentialCache.get(provider)!;
      const { data } = await supabase
        .from('provider_credentials')
        .select('ciphertext')
        .eq('workspace_id', run.workspace_id)
        .eq('provider', provider)
        .maybeSingle();

      let secret: string | null = null;
      if (data?.ciphertext) {
        const masterKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
        if (!masterKey) throw new Error('CREDENTIALS_ENCRYPTION_KEY is not set on the worker');
        secret = decryptSecret(data.ciphertext, masterKey);
      }
      credentialCache.set(provider, secret);
      return secret;
    },

    async runSubworkflow(versionId, inputs) {
      const { data: version, error } = await supabase
        .from('workflow_versions')
        .select('document')
        .eq('id', versionId)
        .single();
      if (error || !version) throw new Error(`Published workflow version ${versionId} not found`);

      const subDoc = parseWorkflowDocument(version.document);
      const result = await executeWorkflow({
        doc: subDoc,
        executors,
        ctx: { ...ctx, workflowInputs: inputs, events: undefined },
      });
      return result.workflowOutputs;
    },

    reportNodeProgress: (nodeId, progress) => updateNodeRunProgress(nodeId, progress),

    persistRemoteAsset: async ({ nodeId, url, mime }) => {
      try {
        return await persistRunAsset(supabase, {
          workspaceId: run.workspace_id,
          runId: run.id,
          nodeId,
          sourceUrl: url,
          mime,
        });
      } catch (err) {
        console.warn(
          `[run ${run.id}] asset persist failed for ${nodeId}, using remote URL:`,
          err instanceof Error ? err.message : err,
        );
        return url;
      }
    },

    fetchAssetBytes: (url) => fetchRunAssetBytes(supabase, url),

    events: {
      onNodeStart: (nodeId) =>
        updateNodeRun(nodeId, { status: 'running', started_at: new Date().toISOString() }),
      onNodeProgress: (nodeId, progress) => updateNodeRunProgress(nodeId, progress),
      onNodeSuccess: (nodeId, outputs) =>
        updateNodeRun(nodeId, {
          status: 'succeeded',
          output: outputs,
          finished_at: new Date().toISOString(),
        }),
      onNodeError: (nodeId, error) =>
        updateNodeRun(nodeId, {
          status: 'failed',
          error: error.message,
          finished_at: new Date().toISOString(),
        }),
    },
  };

  try {
    const result = await executeWorkflow({ doc, executors, ctx, targets, cachedOutputs });
    await finish('succeeded', { outputs: result.workflowOutputs });
    console.log(`[run ${run.id}] succeeded`);
  } catch (err) {
    const message =
      err instanceof ExecutionBlockedError
        ? err.message
        : err instanceof Error
          ? err.message
          : String(err);
    await finish('failed', { error: message });
    console.error(`[run ${run.id}] failed: ${message}`);
  }
}
