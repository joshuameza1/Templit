'use client';

import { useState } from 'react';
import {
  MEDIA_OVERLAY_COUNTER,
  MEDIA_OVERLAY_ICON_BTN,
  MEDIA_OVERLAY_NAV_BTN,
  MEDIA_OVERLAY_ROW,
} from './MediaControlPill';

interface GenerationHistoryControlsProps {
  count: number;
  position: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onDeleteCurrent: () => void;
  onClearAll: () => void;
  onClearExceptCurrent?: () => void;
  onDownloadCurrent?: () => void;
  onDownloadAll?: () => void;
  onShowInfo?: () => void;
  variant?: 'default' | 'overlay';
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path
        d="M8 2.5v7M8 9.5 5.5 7M8 9.5 10.5 7M3.5 11.5h9"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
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

function TrashIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path
        d="M3.5 5.5h9M5.5 5.5V4.25h5V5.5M6.25 5.5v6.25h3.5V5.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type ScopeMenu = 'download' | 'delete' | null;

function ScopeChoiceMenu({
  action,
  overlay,
  count,
  onCurrent,
  onAll,
  onClose,
}: {
  action: 'download' | 'delete';
  overlay: boolean;
  count: number;
  onCurrent: () => void;
  onAll: () => void;
  onClose: () => void;
}) {
  const verb = action === 'download' ? 'Download' : 'Delete';
  const panelClass = overlay
    ? 'absolute right-0 top-full z-30 mt-1 min-w-[9.5rem] overflow-hidden rounded-lg border border-white/20 bg-[#1a1a1f]/95 py-1 shadow-lg backdrop-blur-sm'
    : 'absolute right-0 top-full z-30 mt-1 min-w-[9.5rem] rounded-lg border border-line bg-card py-1 shadow-lg';

  const itemClass = overlay
    ? 'block w-full px-3 py-1.5 text-left text-[11px] text-white/90 hover:bg-white/10'
    : 'block w-full px-3 py-1.5 text-left text-[11px] text-ink hover:bg-card-2';

  const dangerClass = overlay
    ? 'block w-full px-3 py-1.5 text-left text-[11px] text-red-300 hover:bg-white/10'
    : 'block w-full px-3 py-1.5 text-left text-[11px] text-red-400 hover:bg-card-2';

  return (
    <>
      <button
        type="button"
        className="fixed inset-0 z-20 cursor-default"
        aria-label="Close menu"
        onClick={onClose}
      />
      <div className={panelClass}>
        <button
          type="button"
          className={itemClass}
          onClick={() => {
            onCurrent();
            onClose();
          }}
        >
          {verb} current
        </button>
        {count > 1 && (
          <button
            type="button"
            className={action === 'delete' ? dangerClass : itemClass}
            onClick={() => {
              onAll();
              onClose();
            }}
          >
            {verb} all ({count})
          </button>
        )}
      </div>
    </>
  );
}

export function GenerationHistoryControls({
  count,
  position,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onDeleteCurrent,
  onClearAll,
  onDownloadCurrent,
  onDownloadAll,
  onShowInfo,
  variant = 'default',
}: GenerationHistoryControlsProps) {
  const [scopeMenu, setScopeMenu] = useState<ScopeMenu>(null);

  if (count === 0) return null;

  const overlay = variant === 'overlay';
  const canDownload = Boolean(onDownloadCurrent);

  const shellClass = overlay
    ? MEDIA_OVERLAY_ROW
    : `nodrag mb-2 flex h-6 items-center justify-between gap-2 rounded-lg border border-line bg-card-2 px-2`;

  const navBtnClass = overlay
    ? MEDIA_OVERLAY_NAV_BTN
    : 'flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1.5 text-xs text-ink-dim hover:bg-card hover:text-ink disabled:opacity-30';

  const iconBtnClass = overlay
    ? `${MEDIA_OVERLAY_ICON_BTN} relative`
    : 'relative flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-dim hover:bg-card hover:text-ink';

  const dividerClass = overlay ? 'hidden' : 'mx-0.5 h-3 w-px shrink-0 bg-line';

  const runScopedAction = (action: 'download' | 'delete') => {
    if (count > 1) {
      setScopeMenu(action);
      return;
    }
    if (action === 'download') onDownloadCurrent?.();
    else onDeleteCurrent();
  };

  const navControls = (
    <div className={overlay ? MEDIA_OVERLAY_ROW : 'flex items-center gap-0.5'}>
      <button type="button" className={navBtnClass} disabled={!canPrev} onClick={onPrev} aria-label="Previous generation">
        ‹
      </button>
      <span
        className={
          overlay
            ? MEDIA_OVERLAY_COUNTER
            : 'min-w-[3.5rem] text-center text-[11px] tabular-nums leading-none text-ink-dim'
        }
      >
        {position} / {count}
      </span>
      <button type="button" className={navBtnClass} disabled={!canNext} onClick={onNext} aria-label="Next generation">
        ›
      </button>
    </div>
  );

  const actionControls =
    canDownload || count > 0 || onShowInfo ? (
      <div className={overlay ? MEDIA_OVERLAY_ROW : 'flex items-center gap-0.5'}>
        {onShowInfo && (
          <button
            type="button"
            className={iconBtnClass}
            onClick={onShowInfo}
            aria-label="Generation details"
          >
            <InfoIcon className="h-3.5 w-3.5" />
          </button>
        )}
        {canDownload && (
          <div className="relative">
            <button
              type="button"
              className={iconBtnClass}
              onClick={() => runScopedAction('download')}
              aria-label="Download generation"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
            </button>
            {scopeMenu === 'download' && onDownloadCurrent && (
              <ScopeChoiceMenu
                action="download"
                overlay={overlay}
                count={count}
                onCurrent={onDownloadCurrent}
                onAll={onDownloadAll ?? onDownloadCurrent}
                onClose={() => setScopeMenu(null)}
              />
            )}
          </div>
        )}
        <div className="relative">
          <button
            type="button"
            className={iconBtnClass}
            onClick={() => runScopedAction('delete')}
            aria-label="Delete generation"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </button>
          {scopeMenu === 'delete' && (
            <ScopeChoiceMenu
              action="delete"
              overlay={overlay}
              count={count}
              onCurrent={onDeleteCurrent}
              onAll={onClearAll}
              onClose={() => setScopeMenu(null)}
            />
          )}
        </div>
      </div>
    ) : null;

  if (overlay) {
    return (
      <div className="pointer-events-auto absolute inset-x-0 top-2.5 grid grid-cols-[1fr_auto_1fr] items-center px-2.5">
        <div aria-hidden />
        {navControls}
        <div className="justify-self-end">{actionControls}</div>
      </div>
    );
  }

  return (
    <div className={shellClass}>
      {navControls}
      {actionControls && (
        <>
          <div className={dividerClass} aria-hidden />
          {actionControls}
        </>
      )}
    </div>
  );
}
