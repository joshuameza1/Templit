'use client';

import { useCallback, useRef, useState, type RefObject } from 'react';
import type { NodeProps } from '@xyflow/react';
import { readAssetFromNodeOutput } from '@templit/engine';
import {
  buildUploadMeta,
  getPortsForNode,
  NodeType,
  readNodeAsset,
  type MediaAssetKind,
  type NodeGeneration,
  type NodeStoredAsset,
} from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { docTypeOf, toNodeInstance } from '@/lib/flow/convert';
import { nodeCardWidth } from '@/lib/flow/nodeLayout';
import { MEDIA_OVERLAY_ICON_BTN } from '../MediaControlPill';
import {
  MediaPlaybackBar,
  PLAYBACK_CLICK_MOVE_THRESHOLD_PX,
  useMediaPlayback,
} from '../MediaPlaybackControls';
import { AudioWaveformPlayer } from '../AudioWaveformPlayer';
import { useNodeAsset } from '@/hooks/useNodeAsset';
import { assetPreviewProps } from '@/lib/assets/preview';
import { downloadAssetUrlWithDefaultName } from '@/lib/assets/download';
import {
  fileMatchesKind,
  filterAllowedMediaFiles,
  probeMediaFile,
  uploadWorkspaceAsset,
} from '@/lib/assets/upload';
import { AssetLibraryModal } from '../AssetLibraryModal';
import { GenerationInfoModal } from '../GenerationInfoModal';
import { NodeDisplayNameEditor } from '../NodeDisplayNameEditor';
import { NodeCard } from '../NodeCard';
import { useCanvasApi } from '../context';

function ImageIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="5.5" cy="6" r="1.2" fill="currentColor" />
      <path
        d="M2.5 11.5l3-2.5 2.5 2 4-3.5 1.5 1.3"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function VideoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect x="2" y="3.5" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6.5 5.5v5l4.5-2.5-4.5-2.5z" fill="currentColor" />
    </svg>
  );
}

function AudioIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M5.5 4.5v7l5.5-3.5-5.5-3.5z" fill="currentColor" />
      <path
        d="M2.5 6.5v3M4 5.5v5M12 5.5v5M13.5 6.5v3"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function InfoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 7.25V11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="8" cy="5.25" r="0.65" fill="currentColor" />
    </svg>
  );
}

function assetKindFromNodeType(nodeType: string): MediaAssetKind {
  if (nodeType === NodeType.MediaVideo) return 'video';
  if (nodeType === NodeType.MediaAudio) return 'audio';
  return 'image';
}

function defaultExtension(kind: MediaAssetKind): string {
  if (kind === 'video') return '.mp4';
  if (kind === 'audio') return '.mp3';
  return '.png';
}

function assetToGenerationEntry(asset: NodeStoredAsset): NodeGeneration {
  const portValue = { kind: 'asset' as const, url: asset.url, mime: asset.mime };
  const output =
    asset.kind === 'video'
      ? { video: portValue }
      : asset.kind === 'audio'
        ? { audio: portValue }
        : { image: portValue };
  return {
    id: asset.meta?.assetId ?? 'asset',
    savedAt: asset.savedAt,
    output,
    meta: asset.meta,
  };
}

export default function MediaAssetNode(props: NodeProps<CanvasNode>) {
  const nodeType = docTypeOf(props);
  const assetKind = assetKindFromNodeType(nodeType);
  const cardWidth = nodeCardWidth(nodeType);
  const params = props.data.params;
  const { workspaceId, isNodeLocked, notify } = useCanvasApi();
  const locked = isNodeLocked(props.id);

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const emptyPointerRef = useRef<{ x: number; y: number } | null>(null);

  const asset = readNodeAsset(params, assetKind);
  const { setAsset } = useNodeAsset(props.id, params, assetKind);
  const output = asset ? { [assetKind]: { kind: 'asset', url: asset.url, mime: asset.mime } } : undefined;
  const assetUrl = readAssetFromNodeOutput(output, assetKind);
  const ext = defaultExtension(assetKind);
  const hasToolbarPlayback = Boolean(assetUrl && assetKind === 'video');
  const playback = useMediaPlayback(
    assetUrl && assetKind !== 'image' ? assetUrl : undefined,
  );
  const videoRef = playback.mediaRef as RefObject<HTMLVideoElement | null>;

  const downloadAsset = useCallback(async () => {
    if (!assetUrl) return;
    await downloadAssetUrlWithDefaultName(assetUrl, assetKind, ext);
  }, [assetUrl, assetKind, ext]);

  const fillFromFile = useCallback(
    async (files: FileList | File[]) => {
      if (locked) return;
      if (!workspaceId) {
        notify?.('Sign in to upload assets', 'error');
        return;
      }

      const file = filterAllowedMediaFiles(files).find((f) => fileMatchesKind(f, assetKind));
      if (!file) {
        notify?.(`Drop a supported ${assetKind} file`, 'error');
        return;
      }

      setUploading(true);
      try {
        const probed = await probeMediaFile(file);
        if (!probed || probed.kind !== assetKind) {
          notify?.(`That file is not a supported ${assetKind}`, 'error');
          return;
        }

        const uploaded = await uploadWorkspaceAsset(workspaceId, file);
        const meta = buildUploadMeta({
          nodeId: props.id,
          nodeType,
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
          mime: uploaded.mime,
          assetId: uploaded.assetId,
          width: probed.width,
          height: probed.height,
          duration: probed.duration,
        });

        setAsset({
          url: uploaded.url,
          mime: uploaded.mime,
          kind: uploaded.kind,
          savedAt: new Date().toISOString(),
          meta,
        });
        notify?.('Asset uploaded', 'success');
      } catch (err) {
        notify?.(err instanceof Error ? err.message : 'Upload failed', 'error');
      } finally {
        setUploading(false);
      }
    },
    [assetKind, locked, nodeType, notify, props.id, setAsset, workspaceId],
  );

  const onEmptyPointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (locked || uploading || event.button !== 0) return;
      emptyPointerRef.current = { x: event.clientX, y: event.clientY };
    },
    [locked, uploading],
  );

  const onEmptyPointerUp = useCallback(
    (event: React.PointerEvent) => {
      const start = emptyPointerRef.current;
      emptyPointerRef.current = null;
      if (!start || locked || uploading) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved <= PLAYBACK_CLICK_MOVE_THRESHOLD_PX) {
        setLibraryOpen(true);
      }
    },
    [locked, uploading],
  );

  const onEmptyPointerCancel = useCallback(() => {
    emptyPointerRef.current = null;
  }, []);

  const node = toNodeInstance({
    id: props.id,
    type: props.type,
    position: { x: 0, y: 0 },
    data: props.data,
  });
  const ports = getPortsForNode(node);
  const titleIcon =
    assetKind === 'video' ? (
      <VideoIcon className="h-4 w-4 shrink-0 text-ink-dim" />
    ) : assetKind === 'audio' ? (
      <AudioIcon className="h-4 w-4 shrink-0 text-amber-300/80" />
    ) : (
      <ImageIcon className="h-4 w-4 shrink-0 text-ink-dim" />
    );

  const kindLabel = assetKind === 'video' ? 'Video' : assetKind === 'audio' ? 'Audio' : 'Image';
  const kindArticle = assetKind === 'image' ? 'an image' : `a ${assetKind}`;

  return (
    <NodeCard
      nodeId={props.id}
      title={kindLabel}
      layout="media"
      width={cardWidth}
      fillAspectRatio={1}
      inputs={ports.inputs}
      outputs={ports.outputs}
      mediaTitle={<NodeDisplayNameEditor nodeId={props.id} icon={titleIcon} />}
      overlay={
        assetUrl ? (
          <>
            <div className="pointer-events-auto absolute left-2.5 top-2.5 z-10 flex gap-1">
              {assetKind === 'audio' && (
                <button
                  type="button"
                  disabled={locked}
                  className="rounded-full border border-white/25 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/85 backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
                  onClick={() => setLibraryOpen(true)}
                >
                  Replace
                </button>
              )}
            </div>
            <div className="pointer-events-auto absolute right-2.5 top-2.5 z-10 flex gap-1">
              <button
                type="button"
                className={MEDIA_OVERLAY_ICON_BTN}
                onClick={() => setInfoOpen(true)}
                aria-label="Asset details"
              >
                <InfoIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className={MEDIA_OVERLAY_ICON_BTN}
                onClick={() => void downloadAsset()}
                aria-label="Download asset"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden>
                  <path
                    d="M8 2.5v7M8 9.5 5.5 7M8 9.5 10.5 7M3.5 11.5h9"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </>
        ) : undefined
      }
      bottomBar={
        assetUrl && assetKind !== 'audio' ? (
          <div className="nodrag flex w-full flex-col gap-1.5">
            {hasToolbarPlayback && <MediaPlaybackBar playback={playback} />}
            <div className="flex w-full items-center px-0.5">
              <button
                type="button"
                disabled={locked}
                className="rounded-full border border-white/25 bg-black/40 px-3 py-1 text-[11px] font-medium text-white/85 backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
                onClick={() => setLibraryOpen(true)}
              >
                Replace
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      {assetUrl ? (
        assetKind === 'audio' ? (
          <AudioWaveformPlayer url={assetUrl} playback={playback} />
        ) : assetKind === 'video' ? (
          <video
            ref={videoRef}
            {...assetPreviewProps(assetUrl)}
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            {...assetPreviewProps(assetUrl)}
            alt="Media asset"
            className="absolute inset-0 h-full w-full object-contain"
            draggable={false}
          />
        )
      ) : (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center px-6 pb-16 pt-8 transition-colors ${
            fileDragOver ? 'bg-white/[0.06] ring-2 ring-inset ring-white/25' : ''
          } ${uploading ? 'cursor-wait opacity-70' : 'cursor-grab active:cursor-grabbing'}`}
          onPointerDown={onEmptyPointerDown}
          onPointerUp={onEmptyPointerUp}
          onPointerCancel={onEmptyPointerCancel}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'copy';
            setFileDragOver(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setFileDragOver(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setFileDragOver(false);
            void fillFromFile(event.dataTransfer.files);
          }}
        >
          {assetKind === 'video' ? (
            <VideoIcon className="mb-3 h-10 w-10 text-white/15" />
          ) : assetKind === 'audio' ? (
            <AudioIcon className="mb-3 h-10 w-10 text-amber-300/20" />
          ) : (
            <ImageIcon className="mb-3 h-10 w-10 text-white/15" />
          )}
          <p className="pointer-events-none text-center text-[12px] text-white/30">
            {uploading
              ? 'Uploading…'
              : fileDragOver
                ? `Drop ${kindArticle} here`
                : `Click or drop to add ${kindArticle}`}
          </p>
        </div>
      )}

      <AssetLibraryModal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        workspaceId={workspaceId}
        acceptedKind={assetKind}
        onSelect={(selection) => {
          setAsset({
            url: selection.url,
            mime: selection.mime,
            kind: selection.kind,
            savedAt: new Date().toISOString(),
            meta: selection.meta,
          });
        }}
        onNotify={notify}
      />

      <GenerationInfoModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        generation={asset ? assetToGenerationEntry(asset) : null}
      />
    </NodeCard>
  );
}
