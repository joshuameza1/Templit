'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { readAssetFromNodeOutput } from '@templit/engine';
import { parseModelRef, type GenerationJobMeta, type NodeGeneration } from '@templit/schema';
import {
  formatBytes,
  formatDuration,
  formatTimestamp,
  useAssetMetadata,
} from '@/hooks/useAssetMetadata';

interface GenerationInfoModalProps {
  open: boolean;
  onClose: () => void;
  generation: NodeGeneration | null;
  modelLabel?: string;
  position?: number;
  count?: number;
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2 text-[12px] leading-snug">
      <dt className="text-white/45">{label}</dt>
      <dd className="min-w-0 break-words text-white/90">{value}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-white/35">
        {title}
      </h3>
      <dl className="space-y-2">{children}</dl>
    </section>
  );
}

function originLabel(origin: GenerationJobMeta['origin'] | undefined): string {
  if (origin === 'upload') return 'Upload';
  if (origin === 'generation') return 'Generation';
  return '—';
}

function shortId(id: string | undefined): string {
  if (!id) return '—';
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

export function GenerationInfoModal({
  open,
  onClose,
  generation,
  modelLabel,
  position,
  count,
}: GenerationInfoModalProps) {
  const job = generation?.meta;
  const assetPort = generation?.output.audio
    ? 'audio'
    : generation?.output.video
      ? 'video'
      : 'image';
  const assetUrl = generation ? readAssetFromNodeOutput(generation.output, assetPort) ?? undefined : undefined;
  const portValue = generation?.output[assetPort];
  const mimeHint =
    portValue && typeof portValue === 'object' && portValue !== null && 'mime' in portValue
      ? String((portValue as { mime?: string }).mime ?? '')
      : job?.mime ?? undefined;

  const assetMeta = useAssetMetadata(assetPort === 'audio' ? undefined : assetUrl, mimeHint || undefined);
  const isUpload = job?.origin === 'upload';
  const modalTitle = isUpload ? 'Asset details' : 'Generation details';
  const mediaSectionTitle =
    assetPort === 'video' ? 'Video' : assetPort === 'audio' ? 'Audio' : 'Image';
  const storedSize =
    job?.width && job?.height ? `${job.width} × ${job.height}` : null;
  const probedSize =
    assetMeta.width && assetMeta.height
      ? `${assetMeta.width} × ${assetMeta.height}`
      : null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !generation) return null;

  const parsedModel = job?.model ? parseModelRef(job.model) : null;
  const displayModel =
    modelLabel ??
    (parsedModel ? parsedModel.model.split('/').pop() ?? parsedModel.model : job?.model) ??
    '—';

  const requestedSize =
    !isUpload && job?.width && job?.height ? `${job.width} × ${job.height}` : null;
  const actualSize = probedSize ?? storedSize;
  const fileSize = job?.fileSize ?? assetMeta.fileSize;
  const formatMime = job?.mime ?? assetMeta.mime;

  const modal = (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="generation-info-title"
        className="relative z-10 w-full max-w-md overflow-hidden rounded-xl border border-white/15 bg-[#16161a] shadow-2xl shadow-black/50"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div>
            <h2 id="generation-info-title" className="text-sm font-medium text-white">
              {modalTitle}
            </h2>
            {count != null && count > 0 && position != null && (
              <p className="mt-0.5 text-[11px] text-white/40">
                {isUpload ? `Item ${position} of ${count}` : `Job ${position} of ${count}`}
              </p>
            )}
          </div>
          <button
            type="button"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white/50 transition-colors hover:bg-white/10 hover:text-white"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="max-h-[min(70vh,28rem)] space-y-5 overflow-y-auto px-4 py-4">
          <Section title="Source">
            <InfoRow label="Type" value={originLabel(job?.origin)} />
            <InfoRow label="Saved" value={formatTimestamp(generation.savedAt)} />
          </Section>

          {!isUpload && job?.dryRun && job.atlasRequest && (
            <Section title="Atlas dry run">
              <InfoRow label="Status" value="Request not sent" />
              <InfoRow label="Model" value={job.atlasRequest.model} />
              <InfoRow
                label="Endpoint"
                value={
                  <span className="font-mono text-[10px] text-white/70 break-all">
                    {job.atlasRequest.endpoint}
                  </span>
                }
              />
              <InfoRow
                label="Body"
                value={
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded border border-white/10 bg-black/30 p-2 font-mono text-[10px] text-white/75">
                    {JSON.stringify(job.atlasRequest.body, null, 2)}
                  </pre>
                }
              />
            </Section>
          )}

          {!isUpload && (
            <Section title="Job">
              <InfoRow label="Run" value={shortId(job?.runId)} />
              <InfoRow label="Queued" value={formatTimestamp(job?.runCreatedAt)} />
              <InfoRow label="Started" value={formatTimestamp(job?.runStartedAt)} />
              <InfoRow label="Model" value={displayModel} />
              {job?.modelSource && (
                <InfoRow
                  label="Source"
                  value={
                    job.modelSource === 'api'
                      ? 'API'
                      : job.modelSource === 'higgsfield'
                        ? 'Higgsfield'
                        : 'Local'
                  }
                />
              )}
              {job?.aspectRatio && <InfoRow label="Aspect" value={job.aspectRatio} />}
              {job?.resolutionTier && (
                <InfoRow label="Resolution" value={job.resolutionTier} />
              )}
              {requestedSize && <InfoRow label="Requested" value={requestedSize} />}
              {job?.frameCount != null && (
                <InfoRow label="Frames" value={String(job.frameCount)} />
              )}
              {job?.duration != null && (
                <InfoRow label="Duration" value={`${job.duration}s`} />
              )}
              {job?.steps != null && <InfoRow label="Steps" value={String(job.steps)} />}
              {job?.prompt?.trim() && (
                <InfoRow label="Prompt" value={job.prompt.trim()} />
              )}
              {!job && (
                <p className="text-[11px] text-white/35">
                  Job metadata was not recorded for this entry.
                </p>
              )}
            </Section>
          )}

          {isUpload && job && (
            <Section title="Upload">
              {job.fileName && <InfoRow label="File name" value={job.fileName} />}
              <InfoRow label="Asset ID" value={shortId(job.assetId)} />
            </Section>
          )}

          <Section title={mediaSectionTitle}>
            {assetPort !== 'audio' && (
              <InfoRow label="Dimensions" value={actualSize ?? '—'} />
            )}
            {(assetPort === 'video' || assetPort === 'audio') && job?.duration != null && (
              <InfoRow label="Duration" value={formatDuration(job.duration)} />
            )}
            <InfoRow label="File size" value={formatBytes(fileSize)} />
            {formatMime && <InfoRow label="Format" value={formatMime} />}
            {assetUrl && (
              <InfoRow
                label="Asset"
                value={
                  <span className="font-mono text-[10px] text-white/55 break-all">
                    {assetUrl}
                  </span>
                }
              />
            )}
          </Section>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modal, document.body);
}
