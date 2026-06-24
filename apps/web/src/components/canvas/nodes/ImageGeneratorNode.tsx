'use client';

import { useCallback, useEffect, useState } from 'react';
import { useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { readAssetFromNodeOutput } from '@templit/engine';
import {
  aspectOptionsForSource,
  defaultImageGeneratorApiModelRef,
  defaultHiggsfieldImageModelRef,
  filterCuratedImageGeneratorApiModels,
  filterModelsBySource,
  getPortsForNode,
  inferAspectFromDimensions,
  inferModelSourceFilter,
  inferResolutionTier,
  NodeType,
  parseImageAspectRatio,
  parseImageResolutionTier,
  parseModelRef,
  promptToDownloadBasename,
  ProviderId,
  resolutionOptionsForSource,
  resolveAtlasImageRequestParams,
  resolveImageDimensions,
  type ImageAspectRatio,
  type ImageResolutionTier,
  type ModelSourceFilter,
} from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import { nodeCardWidth } from '@/lib/flow/nodeLayout';
import { useModelCatalog } from '@/hooks/useModelCatalog';
import { useNodeGenerations } from '@/hooks/useNodeGenerations';
import { assetPreviewProps } from '@/lib/assets/preview';
import { downloadAssetUrlWithDefaultName } from '@/lib/assets/download';
import { GenerationHistoryControls } from '../GenerationHistoryControls';
import { GenerationInfoModal } from '../GenerationInfoModal';
import { AtlasDryRunPreviewPanel } from '../AtlasDryRunPreviewPanel';
import { AspectShapeIcon, MediaControlPill } from '../MediaControlPill';
import { useCanvasApi } from '../context';
import { MediaRunCluster } from '../MediaRunCluster';
import { MediaSourceToggle } from '../MediaSourceToggle';
import { NodeDisplayNameEditor } from '../NodeDisplayNameEditor';
import { NodeCard } from '../NodeCard';

const CARD_WIDTH = nodeCardWidth(NodeType.ImageGenerator);

function readStoredAspect(
  params: Record<string, unknown>,
  source: ModelSourceFilter,
  width: number,
  height: number,
): ImageAspectRatio {
  if (typeof params.aspectRatio === 'string') {
    return parseImageAspectRatio(params.aspectRatio, source);
  }
  if (width > 0 && height > 0) {
    return inferAspectFromDimensions(width, height);
  }
  return source === 'api' ? 'auto' : '1:1';
}

function readStoredResolution(
  params: Record<string, unknown>,
  source: ModelSourceFilter,
  width: number,
  height: number,
): ImageResolutionTier {
  if (typeof params.resolutionTier === 'string') {
    return parseImageResolutionTier(params.resolutionTier, source);
  }
  if (width > 0 && height > 0) {
    return inferResolutionTier(width, height);
  }
  return '1K';
}

function readBatchCount(params: Record<string, unknown>): number {
  const raw = params.batchCount;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(8, Math.trunc(n)));
}

function ImageIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="5.5" cy="6" r="1.2" fill="currentColor" />
      <path d="M2.5 11.5l3-2.5 2.5 2 4-3.5 1.5 1.3" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function aspectShortLabel(value: ImageAspectRatio): string {
  return value === 'auto' ? 'Auto' : value;
}

function resolutionShortLabel(value: ImageResolutionTier): string {
  return value === 'default' ? '1K' : value;
}

export default function ImageGeneratorNode(props: NodeProps<CanvasNode>) {
  const { updateParams, workspaceId } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const params = props.data.params;
  const imageInputs = Math.max(0, Number(params.imageInputs) || 0);
  const model = typeof params.model === 'string' ? params.model : '';
  const modelSource: ModelSourceFilter =
    params.modelSource === 'api' || params.modelSource === 'higgsfield'
      ? params.modelSource
      : model
        ? inferModelSourceFilter(model)
        : 'api';

  useEffect(() => {
    if (imageInputs !== 1) {
      updateParams(props.id, { imageInputs: 1 });
      requestAnimationFrame(() => updateNodeInternals(props.id));
    }
  }, [imageInputs, props.id, updateNodeInternals, updateParams]);

  const [infoOpen, setInfoOpen] = useState(false);

  const {
    output,
    items,
    index,
    count,
    position,
    canPrev,
    canNext,
    goPrev,
    goNext,
    deleteCurrent,
    clearAll,
  } = useNodeGenerations(props.id, params);

  const currentGeneration = items[index] ?? null;

  const downloadCurrent = useCallback(async () => {
    const url = readAssetFromNodeOutput(items[index]?.output, 'image');
    if (!url) return;
    const basename = promptToDownloadBasename(
      items[index]?.meta?.prompt,
      `generation-${index + 1}`,
    );
    await downloadAssetUrlWithDefaultName(url, basename, '.png');
  }, [items, index]);

  const downloadAll = useCallback(async () => {
    for (let i = 0; i < items.length; i++) {
      const url = readAssetFromNodeOutput(items[i]?.output, 'image');
      if (!url) continue;
      const basename = promptToDownloadBasename(items[i]?.meta?.prompt, `generation-${i + 1}`);
      await downloadAssetUrlWithDefaultName(url, basename, '.png');
    }
  }, [items]);

  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const { models, loading, higgsfieldConfigured } = useModelCatalog(workspaceId, 'image');

  const apiModels = filterCuratedImageGeneratorApiModels(models);
  const higgsfieldModels = filterModelsBySource(models, 'higgsfield');
  const filtered =
    modelSource === 'api' ? apiModels : higgsfieldModels;

  const legacyWidth = Number(params.width) || 0;
  const legacyHeight = Number(params.height) || 0;

  const aspectRatio = readStoredAspect(params, modelSource, legacyWidth, legacyHeight);
  const resolutionTier = readStoredResolution(params, modelSource, legacyWidth, legacyHeight);
  const batchCount = readBatchCount(params);

  const selected = models.find((m) => m.id === model);
  const activeModel = filtered.find((m) => m.id === model) ?? selected;
  const staleSelection = model && !filtered.some((m) => m.id === model);

  useEffect(() => {
    if (loading || modelSource !== 'api') return;
    if (model && apiModels.some((m) => m.id === model)) return;
    if (apiModels.length === 0) return;
    const defaultId = defaultImageGeneratorApiModelRef(models);
    const entry = apiModels.find((m) => m.id === defaultId) ?? apiModels[0];
    updateParams(props.id, {
      model: entry.id,
      imageVariants: entry.imageVariants,
    });
  }, [loading, modelSource, model, apiModels, models, props.id, updateParams]);

  useEffect(() => {
    if (loading || modelSource !== 'higgsfield') return;
    if (model && higgsfieldModels.some((m) => m.id === model)) return;
    if (higgsfieldModels.length === 0) return;
    const defaultId = defaultHiggsfieldImageModelRef();
    const entry = higgsfieldModels.find((m) => m.id === defaultId) ?? higgsfieldModels[0];
    updateParams(props.id, {
      model: entry.id,
      imageInputs: 1,
    });
    requestAnimationFrame(() => updateNodeInternals(props.id));
  }, [
    higgsfieldConfigured,
    higgsfieldModels,
    loading,
    model,
    modelSource,
    props.id,
    updateNodeInternals,
    updateParams,
  ]);

  const imageUrl = readAssetFromNodeOutput(output, 'image');
  const modelLabel = activeModel?.label ?? (loading ? '…' : 'Model');

  const applyOutputSettings = (patch: Record<string, unknown>) => {
    const nextSource =
      patch.modelSource === 'api' || patch.modelSource === 'higgsfield'
        ? (patch.modelSource as ModelSourceFilter)
        : modelSource;
    const merged = { ...params, ...patch };

    if (nextSource === 'api') {
      const modelStr = typeof merged.model === 'string' ? merged.model : model;
      const parsed = modelStr ? parseModelRef(modelStr) : null;
      if (parsed?.provider === ProviderId.AtlasCloud) {
        const atlas = resolveAtlasImageRequestParams(parsed.model, merged);
        updateParams(props.id, {
          ...patch,
          width: atlas.width ?? 1024,
          height: atlas.height ?? 1024,
        });
        return;
      }
    }

    const next = resolveImageDimensions(merged, nextSource);
    updateParams(props.id, {
      ...patch,
      width: next.width,
      height: next.height,
    });
  };

  const setModelSource = (next: ModelSourceFilter) => {
    const nextModels = next === 'api' ? apiModels : higgsfieldModels;
    const keepCurrent = nextModels.some((m) => m.id === model);
    const nextEntry = keepCurrent ? activeModel : nextModels[0];
    const nextModelId = keepCurrent ? model : (nextModels[0]?.id ?? '');
    applyOutputSettings({
      modelSource: next,
      model: nextModelId,
      imageVariants: nextEntry?.imageVariants,
      imageInputs: 1,
    });
    requestAnimationFrame(() => updateNodeInternals(props.id));
  };

  const setModel = (modelId: string) => {
    const entry = filtered.find((m) => m.id === modelId);
    applyOutputSettings({
      model: modelId,
      imageVariants: entry?.imageVariants,
    });
    requestAnimationFrame(() => updateNodeInternals(props.id));
  };

  return (
    <NodeCard
      nodeId={props.id}
      title="Image Generator"
      layout="media"
      width={CARD_WIDTH}
      fillAspectRatio={1}
      inputs={ports.inputs}
      outputs={ports.outputs}
      mediaTitle={
        <NodeDisplayNameEditor
          nodeId={props.id}
          icon={<ImageIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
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
              onDownloadCurrent={() => void downloadCurrent()}
              onDownloadAll={() => void downloadAll()}
              onShowInfo={() => setInfoOpen(true)}
            />
          </div>
        ) : undefined
      }
      bottomBar={
        <div className="nodrag flex w-full items-center gap-1.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            <MediaSourceToggle
              value={modelSource}
              onChange={setModelSource}
              apiDisabled={!loading && apiModels.length === 0}
              higgsfieldDisabled={!loading && !higgsfieldConfigured}
            />

            <MediaControlPill
              label={modelLabel}
              value={model}
              disabled={loading || filtered.length === 0}
              onChange={setModel}
            >
              {loading && <option value="">…</option>}
              {!loading && filtered.length === 0 && (
                <option value="">
                  {modelSource === 'higgsfield'
                    ? !higgsfieldConfigured
                      ? 'Run higgsfield auth login'
                      : 'No Higgsfield models'
                    : 'No API models'}
                </option>
              )}
              {!loading &&
                filtered.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              {!loading && staleSelection && (
                <option value={model}>{model.split(':').slice(1).join(':') || model}</option>
              )}
            </MediaControlPill>

            <MediaControlPill
              icon={<AspectShapeIcon ratio={aspectRatio} />}
              label={aspectShortLabel(aspectRatio)}
              value={aspectRatio}
              onChange={(v) => applyOutputSettings({ aspectRatio: v as ImageAspectRatio })}
            >
              {aspectOptionsForSource(modelSource).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </MediaControlPill>

            <MediaControlPill
              label={resolutionShortLabel(resolutionTier)}
              value={resolutionTier}
              onChange={(v) => applyOutputSettings({ resolutionTier: v as ImageResolutionTier })}
            >
              {resolutionOptionsForSource(modelSource).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </MediaControlPill>
          </div>

          <MediaRunCluster
            nodeId={props.id}
            batchCount={batchCount}
            onBatchCountChange={(count) => updateParams(props.id, { batchCount: count })}
          />
        </div>
      }
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...assetPreviewProps(imageUrl)}
          alt="Generated"
          className="absolute inset-0 h-full w-full object-contain"
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-20 pt-8">
          <ImageIcon className="mb-3 h-10 w-10 text-white/15" />
          <p className="text-center text-[12px] text-white/30">Generated image will appear here</p>
        </div>
      )}

      <AtlasDryRunPreviewPanel output={output} />

      <GenerationInfoModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        generation={currentGeneration}
        modelLabel={modelLabel}
        position={position}
        count={count}
      />
    </NodeCard>
  );
}
