'use client';

import { useEffect, useState } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useStore, useUpdateNodeInternals } from '@xyflow/react';
import {
  defaultAssistantModelRef,
  filterModelsBySource,
  getPortsForNode,
  ProviderId,
} from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import { useModelCatalog } from '@/hooks/useModelCatalog';
import { useNodeGenerations } from '@/hooks/useNodeGenerations';
import { AtlasPriceEstimate } from '../AtlasPriceEstimate';
import { GenerationHistoryControls } from '../GenerationHistoryControls';
import { MediaControlPill } from '../MediaControlPill';
import { useCanvasApi } from '../context';
import { MediaRunButton, NodeCard } from '../NodeCard';
import {
  AssistantIcon,
  STANDARD_MEDIA_PROPS,
  UtilityMediaBody,
  UtilityMediaEmpty,
  UtilityMediaTitle,
  UtilityMediaToolbar,
} from '../UtilityMediaChrome';

/**
 * Assistant — Atlas Cloud LLM (API).
 * Inputs: Prompt* / System Prompt / References (multi-wire). Output: Text.
 */
export default function AssistantNode(props: NodeProps<CanvasNode>) {
  const { updateParams, workspaceId } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const params = props.data.params;
  const {
    output,
    count,
    position,
    canPrev,
    canNext,
    goPrev,
    goNext,
    deleteCurrent,
    clearAll,
    clearExceptCurrent,
  } = useNodeGenerations(props.id, params);
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const { models, loading } = useModelCatalog(workspaceId, 'text');

  const defaultModel = defaultAssistantModelRef();
  const model = typeof props.data.params.model === 'string' ? props.data.params.model : defaultModel;

  const apiModels = filterModelsBySource(models, 'api');
  const filtered = apiModels;

  const imageInputs = Math.max(0, Number(params.imageInputs) || 0);

  const maxWiredImagePort = useStore((state) => {
    let max = 0;
    for (const edge of state.edges) {
      if (edge.target !== props.id || !edge.targetHandle?.startsWith('image_')) continue;
      const n = Number(edge.targetHandle.split('_')[1]) || 0;
      if (n > max) max = n;
    }
    return max;
  });

  useEffect(() => {
    if (imageInputs === 0) {
      updateParams(props.id, { imageInputs: 1 });
      requestAnimationFrame(() => updateNodeInternals(props.id));
      return;
    }
    if (imageInputs > 1 && maxWiredImagePort > imageInputs) {
      updateParams(props.id, { imageInputs: maxWiredImagePort });
      requestAnimationFrame(() => updateNodeInternals(props.id));
    }
  }, [maxWiredImagePort, imageInputs, props.id, updateParams, updateNodeInternals]);

  const text = output && typeof output.text === 'string' ? output.text : null;

  const selected = models.find((m) => m.id === model) ?? filtered.find((m) => m.id === model);
  const staleSelection = model && !filtered.some((m) => m.id === model);
  const modelLabel = selected?.label ?? (loading ? '…' : 'Model');

  return (
    <NodeCard
      nodeId={props.id}
      title="Assistant"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          nodeId={props.id}
          icon={<AssistantIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Assistant"
        />
      }
      overlay={
        count > 0 ? (
          <div className="pointer-events-none absolute inset-0">
            <GenerationHistoryControls
              variant="overlay"
              count={count}
              position={position}
              canPrev={canPrev}
              canNext={canNext}
              onPrev={goPrev}
              onNext={goNext}
              onDeleteCurrent={deleteCurrent}
              onClearAll={clearAll}
              onClearExceptCurrent={clearExceptCurrent}
            />
          </div>
        ) : undefined
      }
      bottomBar={
        <UtilityMediaToolbar>
          <MediaControlPill
            label={modelLabel}
            value={model}
            disabled={loading || filtered.length === 0}
            onChange={(modelId) => updateParams(props.id, { model: modelId })}
          >
            {loading && <option value="">…</option>}
            {!loading && filtered.length === 0 && <option value="">No API models</option>}
            {filtered.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
            {!loading && staleSelection && (
              <option value={model}>{model.split(':').slice(1).join(':') || model}</option>
            )}
          </MediaControlPill>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <MediaRunButton nodeId={props.id} />
          </div>
        </UtilityMediaToolbar>
      }
    >
      {text ? (
        <UtilityMediaBody>
          <p className="templit-utility-media-content">{text}</p>
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<AssistantIcon className="h-10 w-10 text-white/15" />}>
          Generated text will appear here
        </UtilityMediaEmpty>
      )}

      {selected?.provider === ProviderId.AtlasCloud && (
        <div className="pointer-events-none absolute left-3 top-3 z-10">
          <AtlasPriceEstimate model={selected} kind="text" />
        </div>
      )}
    </NodeCard>
  );
}
