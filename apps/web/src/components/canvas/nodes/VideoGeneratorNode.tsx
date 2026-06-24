'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';
import { useStore, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { readAssetFromNodeOutput } from '@templit/engine';
import {
  aspectOptionsForVideoFamily,
  defaultVideoGeneratorApiModelRef,
  durationOptionsForVideoFamily,
  durationShortLabel,
  defaultVideoApiInputPortsFromConfig,
  filterCuratedVideoGeneratorApiModels,
  getPortsForNode,
  NodeType,
  parseModelRef,
  parseVideoAspectRatio,
  parseVideoResolution,
  readVideoDurationSeconds,
  resolutionOptionsForVideoFamily,
  videoModelFamilyKey,
  isKlingV3Family,
  type VideoAspectRatio,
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
import { MediaPlaybackBar, useMediaPlayback } from '../MediaPlaybackControls';
import { useCanvasApi } from '../context';
import { MediaRunCluster } from '../MediaRunCluster';
import { NodeDisplayNameEditor } from '../NodeDisplayNameEditor';
import { NodeCard } from '../NodeCard';

const CARD_WIDTH = nodeCardWidth(NodeType.VideoGenerator);

function readBatchCount(params: Record<string, unknown>): number {
  const raw = params.batchCount;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(8, Math.trunc(n)));
}

function aspectShortLabel(value: VideoAspectRatio): string {
  if (value === 'auto') return 'Auto';
  if (value === 'adaptive') return 'Adaptive';
  return value;
}

function VideoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect x="2" y="3.5" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6.5 5.5v5l4.5-2.5-4.5-2.5z" fill="currentColor" />
    </svg>
  );
}

export default function VideoGeneratorNode(props: NodeProps<CanvasNode>) {
  const { updateParams, workspaceId } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const params = props.data.params;
  const [infoOpen, setInfoOpen] = useState(false);

  const imageInputs = Math.max(0, Number(params.imageInputs) || 0);
  const videoInputs = Math.max(0, Number(params.videoInputs) || 0);
  const audioInputs = Math.max(0, Number(params.audioInputs) || 0);

  const maxWiredImagePort = useStore((state) => {
    let max = 0;
    for (const edge of state.edges) {
      if (edge.target !== props.id || !edge.targetHandle?.startsWith('image_')) continue;
      const n = Number(edge.targetHandle.split('_')[1]) || 0;
      if (n > max) max = n;
    }
    return max;
  });

  const maxWiredVideoPort = useStore((state) => {
    let max = 0;
    for (const edge of state.edges) {
      if (edge.target !== props.id || !edge.targetHandle?.startsWith('video_')) continue;
      const n = Number(edge.targetHandle.split('_')[1]) || 0;
      if (n > max) max = n;
    }
    return max;
  });

  const maxWiredAudioPort = useStore((state) => {
    let max = 0;
    for (const edge of state.edges) {
      if (edge.target !== props.id || !edge.targetHandle?.startsWith('audio_')) continue;
      const n = Number(edge.targetHandle.split('_')[1]) || 0;
      if (n > max) max = n;
    }
    return max;
  });

  useEffect(() => {
    const model = typeof params.model === 'string' ? params.model : '';
    const parsed = model ? parseModelRef(model) : null;
    const family = parsed ? videoModelFamilyKey(parsed.model) : 'bytedance/seedance-2.0';
    const defaults = defaultVideoApiInputPortsFromConfig(family);
    const patch: Record<string, unknown> = {};
    if (imageInputs < defaults.imageInputs) patch.imageInputs = defaults.imageInputs;
    if (videoInputs < defaults.videoInputs) patch.videoInputs = defaults.videoInputs;
    if (audioInputs < defaults.audioInputs) patch.audioInputs = defaults.audioInputs;
    if (Object.keys(patch).length > 0) {
      updateParams(props.id, patch);
      requestAnimationFrame(() => updateNodeInternals(props.id));
      return;
    }

    if (imageInputs > 0 && maxWiredImagePort > imageInputs) {
      updateParams(props.id, { imageInputs: maxWiredImagePort });
      requestAnimationFrame(() => updateNodeInternals(props.id));
    }
    if (videoInputs > 0 && maxWiredVideoPort > videoInputs) {
      updateParams(props.id, { videoInputs: maxWiredVideoPort });
      requestAnimationFrame(() => updateNodeInternals(props.id));
    }
    if (audioInputs > 0 && maxWiredAudioPort > audioInputs) {
      updateParams(props.id, { audioInputs: maxWiredAudioPort });
      requestAnimationFrame(() => updateNodeInternals(props.id));
    }
  }, [
    audioInputs,
    imageInputs,
    maxWiredAudioPort,
    maxWiredImagePort,
    maxWiredVideoPort,
    params.model,
    props.id,
    updateNodeInternals,
    updateParams,
    videoInputs,
  ]);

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
    const url = readAssetFromNodeOutput(items[index]?.output, 'video');
    if (!url) return;
    await downloadAssetUrlWithDefaultName(url, `generation-${index + 1}`, '.mp4');
  }, [items, index]);

  const downloadAll = useCallback(async () => {
    for (let i = 0; i < items.length; i++) {
      const url = readAssetFromNodeOutput(items[i]?.output, 'video');
      if (url) await downloadAssetUrlWithDefaultName(url, `generation-${i + 1}`, '.mp4');
    }
  }, [items]);

  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const { models, loading } = useModelCatalog(workspaceId, 'video');

  const model = typeof params.model === 'string' ? params.model : '';

  const apiModels = filterCuratedVideoGeneratorApiModels(models);
  const filtered = apiModels;

  const parsedModel = model ? parseModelRef(model) : null;
  const familyKey = parsedModel
    ? videoModelFamilyKey(parsedModel.model)
    : 'bytedance/seedance-2.0';

  useEffect(() => {
    if (!isKlingV3Family(familyKey)) return;
    if (audioInputs > 0) {
      updateParams(props.id, { audioInputs: 0 });
      requestAnimationFrame(() => updateNodeInternals(props.id));
    }
  }, [audioInputs, familyKey, props.id, updateNodeInternals, updateParams]);

  const aspectRatio = parseVideoAspectRatio(params.aspectRatio, 'api');
  const videoResolution =
    typeof params.videoResolution === 'string'
      ? params.videoResolution
      : parseVideoResolution(params.resolutionTier, familyKey);
  const durationSec = readVideoDurationSeconds(params, familyKey);
  const batchCount = readBatchCount(params);

  const selected = models.find((m) => m.id === model);
  const activeModel = filtered.find((m) => m.id === model) ?? selected;
  const staleSelection = model && !filtered.some((m) => m.id === model);
  const modelLabel = activeModel?.label ?? (loading ? '…' : 'Model');

  useEffect(() => {
    if (loading) return;
    if (model && apiModels.some((m) => m.id === model)) return;
    if (apiModels.length === 0) return;
    const defaultId = defaultVideoGeneratorApiModelRef(models);
    const entry = apiModels.find((m) => m.id === defaultId) ?? apiModels[0];
    updateParams(props.id, {
      model: entry.id,
      videoVariants: entry.videoVariants,
      modelSource: 'api',
      ...defaultVideoApiInputPortsFromConfig(videoModelFamilyKey(parseModelRef(entry.id)?.model ?? '')),
    });
  }, [loading, model, apiModels, models, props.id, updateParams]);

  const videoUrl = readAssetFromNodeOutput(output, 'video');
  const playback = useMediaPlayback(videoUrl ?? undefined);
  const videoRef = playback.mediaRef as RefObject<HTMLVideoElement | null>;

  const setModel = (modelId: string) => {
    const entry = filtered.find((m) => m.id === modelId);
    const parsed = parseModelRef(modelId);
    const nextFamily = parsed ? videoModelFamilyKey(parsed.model) : '';
    const patch: Record<string, unknown> = {
      model: modelId,
      videoVariants: entry?.videoVariants,
    };
    if (isKlingV3Family(nextFamily)) {
      patch.audioInputs = 0;
    } else if (audioInputs === 0) {
      patch.audioInputs = 1;
    }
    const defaults = defaultVideoApiInputPortsFromConfig(nextFamily);
    if (imageInputs < defaults.imageInputs) patch.imageInputs = defaults.imageInputs;
    if (videoInputs < defaults.videoInputs) patch.videoInputs = defaults.videoInputs;
    const clampedDuration = readVideoDurationSeconds(params, nextFamily);
    if (Number(params.duration) !== clampedDuration) patch.duration = clampedDuration;
    updateParams(props.id, patch);
    requestAnimationFrame(() => updateNodeInternals(props.id));
  };

  const aspectOptions = aspectOptionsForVideoFamily(familyKey, 'api');
  const resolutionOptions = resolutionOptionsForVideoFamily(familyKey, 'api');
  const durationOptions = durationOptionsForVideoFamily(familyKey, 'api');
  const durationValue = String(durationSec);

  useEffect(() => {
    const raw = Number(params.duration);
    if (!Number.isFinite(raw)) return;
    const clamped = readVideoDurationSeconds(params, familyKey);
    if (raw !== clamped) {
      updateParams(props.id, { duration: clamped });
    }
  }, [familyKey, params.duration, props.id, updateParams]);

  return (
    <NodeCard
      nodeId={props.id}
      title="Video Generator"
      layout="media"
      width={CARD_WIDTH}
      fillAspectRatio={1}
      inputs={ports.inputs}
      outputs={ports.outputs}
      mediaTitle={
        <NodeDisplayNameEditor
          nodeId={props.id}
          icon={<VideoIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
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
        <div className="nodrag flex w-full flex-col gap-1.5">
          {videoUrl && <MediaPlaybackBar playback={playback} />}
          <div className="flex w-full items-center gap-1.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            <MediaControlPill
              label={modelLabel}
              value={model}
              disabled={loading || filtered.length === 0}
              onChange={setModel}
            >
              {loading && <option value="">…</option>}
              {!loading && filtered.length === 0 && <option value="">No API models</option>}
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
              icon={
                <AspectShapeIcon
                  ratio={
                    aspectRatio === 'adaptive' || aspectRatio === '21:9'
                      ? 'auto'
                      : aspectRatio
                  }
                />
              }
              label={aspectShortLabel(aspectRatio)}
              value={aspectRatio}
              onChange={(v) => updateParams(props.id, { aspectRatio: v })}
            >
              {aspectOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </MediaControlPill>

            <MediaControlPill
              label={videoResolution}
              value={videoResolution}
              onChange={(v) => updateParams(props.id, { videoResolution: v })}
            >
              {resolutionOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </MediaControlPill>

            <MediaControlPill
              label={durationShortLabel(params, 'api', familyKey)}
              value={durationValue}
              onChange={(v) => updateParams(props.id, { duration: Number(v) })}
            >
              {durationOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </MediaControlPill>
          </div>

          <MediaRunCluster
            nodeId={props.id}
            batchCount={batchCount}
            onBatchCountChange={(n) => updateParams(props.id, { batchCount: n })}
          />
          </div>
        </div>
      }
    >
      {videoUrl ? (
        <video
          ref={videoRef}
          {...assetPreviewProps(videoUrl)}
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full object-contain"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-20 pt-8">
          <VideoIcon className="mb-3 h-10 w-10 text-white/15" />
          <p className="text-center text-[12px] text-white/30">Generated video will appear here</p>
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
