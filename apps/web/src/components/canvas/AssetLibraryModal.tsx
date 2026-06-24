'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buildUploadMeta, NodeType, type GenerationJobMeta, type MediaAssetKind } from '@templit/schema';
import { assetPreviewProps } from '@/lib/assets/preview';
import { fetchCatalogAssets } from '@/lib/assets/catalogClient';
import type { AssetCatalogCategory, CatalogAsset } from '@/lib/assets/catalog';
import {
  fileMatchesKind,
  filterAllowedMediaFiles,
  probeMediaFile,
  uploadWorkspaceAsset,
} from '@/lib/assets/upload';

export interface AssetLibrarySelection {
  url: string;
  mime: string;
  kind: MediaAssetKind;
  meta?: GenerationJobMeta;
}

interface AssetLibraryModalProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string | null;
  acceptedKind: MediaAssetKind;
  onSelect: (asset: AssetLibrarySelection) => void;
  onNotify?: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

type TabId = AssetCatalogCategory;

const MEDIA_NODE_TYPE: Record<MediaAssetKind, string> = {
  image: NodeType.MediaImage,
  video: NodeType.MediaVideo,
  audio: NodeType.MediaAudio,
};

function uploadAcceptForKind(kind: MediaAssetKind): string {
  if (kind === 'video') return 'video/mp4,video/webm,.mp4,.webm';
  if (kind === 'audio') return 'audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a';
  return 'image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif';
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function AudioThumbIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path d="M9 6v12l8-6-8-6z" fill="currentColor" opacity="0.85" />
      <path
        d="M4 10v4M6 8v8M18 7v10M20 10v4"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function AssetThumb({
  asset,
  selected,
  onClick,
}: {
  asset: CatalogAsset;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative aspect-square overflow-hidden rounded-xl border bg-[#1a1a1f] transition-colors ${
        selected
          ? 'border-white/60 ring-2 ring-white/30'
          : 'border-white/10 hover:border-white/25'
      }`}
    >
      {asset.kind === 'video' ? (
        <video
          {...assetPreviewProps(asset.url)}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
        />
      ) : asset.kind === 'audio' ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#1c1910] to-[#141418] px-2">
          <AudioThumbIcon className="h-8 w-8 text-amber-300/70" />
          {asset.fileName && (
            <p className="mt-2 line-clamp-2 w-full text-center text-[9px] text-white/45">
              {asset.fileName}
            </p>
          )}
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...assetPreviewProps(asset.url)}
          alt=""
          className="h-full w-full object-cover"
          draggable={false}
        />
      )}
      {asset.kind === 'video' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white/90">
            ▶
          </div>
        </div>
      )}
    </button>
  );
}

function UploadDropCard({
  acceptedKind,
  uploading,
  onFiles,
}: {
  acceptedKind: MediaAssetKind;
  uploading: boolean;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const accept = uploadAcceptForKind(acceptedKind);

  const handleFiles = (list: FileList | File[]) => {
    const files = filterAllowedMediaFiles(list).filter((f) => fileMatchesKind(f, acceptedKind));
    if (files.length > 0) onFiles(files);
  };

  return (
    <div
      className={`flex aspect-square cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed transition-colors ${
        dragOver
          ? 'border-white/40 bg-white/10'
          : 'border-white/15 bg-[#141418] hover:border-white/30 hover:bg-white/[0.04]'
      } ${uploading ? 'pointer-events-none opacity-60' : ''}`}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white/70">
        <PlusIcon className="h-6 w-6" />
      </div>
      <p className="text-sm font-medium text-white/85">
        {uploading ? 'Uploading…' : 'Upload media'}
      </p>
      <p className="mt-1 px-4 text-center text-[11px] text-white/40">
        Click or drop {acceptedKind} files
      </p>
    </div>
  );
}

export function AssetLibraryModal({
  open,
  onClose,
  workspaceId,
  acceptedKind,
  onSelect,
  onNotify,
}: AssetLibraryModalProps) {
  const [tab, setTab] = useState<TabId>('uploads');
  const [assets, setAssets] = useState<CatalogAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const loadAssets = useCallback(async () => {
    if (!workspaceId || !open) return;
    setLoading(true);
    try {
      const list = await fetchCatalogAssets(workspaceId, tab);
      setAssets(list.filter((a) => a.kind === acceptedKind));
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to load assets', 'error');
      setAssets([]);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, open, tab, acceptedKind, onNotify]);

  useEffect(() => {
    if (!open) return;
    void loadAssets();
  }, [open, loadAssets]);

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

  const handleUpload = useCallback(
    async (files: File[]) => {
      if (!workspaceId || files.length === 0) return;
      setUploading(true);
      try {
        for (const file of files) {
          const probed = await probeMediaFile(file);
          if (!probed || probed.kind !== acceptedKind) continue;

          const uploaded = await uploadWorkspaceAsset(workspaceId, file);
          const meta = buildUploadMeta({
            nodeId: '',
            nodeType: MEDIA_NODE_TYPE[acceptedKind],
            fileName: uploaded.fileName,
            fileSize: uploaded.fileSize,
            mime: uploaded.mime,
            assetId: uploaded.assetId,
            width: probed.width,
            height: probed.height,
            duration: probed.duration,
          });

          onSelect({ url: uploaded.url, mime: uploaded.mime, kind: uploaded.kind, meta });
          onNotify?.('Asset uploaded', 'success');
          onClose();
          return;
        }
        onNotify?.(`Please upload a ${acceptedKind} file`, 'error');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Upload failed', 'error');
      } finally {
        setUploading(false);
      }
    },
    [workspaceId, acceptedKind, onSelect, onNotify, onClose],
  );

  const pickAsset = (asset: CatalogAsset) => {
    const meta: GenerationJobMeta =
      asset.category === 'uploads'
        ? buildUploadMeta({
            nodeId: '',
            nodeType: MEDIA_NODE_TYPE[acceptedKind],
            fileName: asset.fileName ?? asset.id,
            fileSize: asset.fileSize ?? 0,
            mime: asset.mime,
            assetId: asset.category === 'uploads' ? asset.id : undefined,
          })
        : {
            origin: 'generation',
            mime: asset.mime,
            fileName: asset.fileName,
            fileSize: asset.fileSize,
          };

    onSelect({ url: asset.url, mime: asset.mime, kind: asset.kind, meta });
    onClose();
  };

  if (!open) return null;

  const tabClass = (id: TabId) =>
    `rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
      tab === id ? 'bg-white/12 text-white' : 'text-white/45 hover:text-white/70'
    }`;

  const modal = (
    <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-library-title"
        className="relative z-10 flex h-[min(85vh,42rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#121216] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 id="asset-library-title" className="text-base font-medium text-white">
              Replace {acceptedKind}
            </h2>
            <p className="mt-0.5 text-[11px] text-white/40">
              Choose from your library or upload new media
            </p>
          </div>
          <button
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="flex gap-1 border-b border-white/8 px-5 py-2">
          <button type="button" className={tabClass('uploads')} onClick={() => setTab('uploads')}>
            Uploads
          </button>
          <button
            type="button"
            className={tabClass('generations')}
            onClick={() => setTab('generations')}
          >
            Generations
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <p className="text-center text-sm text-white/40">Loading…</p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {tab === 'uploads' && (
                <UploadDropCard
                  acceptedKind={acceptedKind}
                  uploading={uploading}
                  onFiles={(files) => void handleUpload(files)}
                />
              )}
              {assets.map((asset) => (
                <AssetThumb
                  key={asset.storagePath}
                  asset={asset}
                  selected={false}
                  onClick={() => pickAsset(asset)}
                />
              ))}
              {!loading && assets.length === 0 && tab === 'generations' && (
                <div className="col-span-full py-12 text-center text-sm text-white/35">
                  No generations in storage yet. Run a generator or upload media to populate this
                  library.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modal, document.body);
}
