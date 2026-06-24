'use client';

import { useEffect } from 'react';

export type StatusKind = 'info' | 'success' | 'error';

export interface StatusToastProps {
  message: string | null;
  kind?: StatusKind;
  onDismiss: () => void;
}

function kindStyles(kind: StatusKind): string {
  switch (kind) {
    case 'error':
      return 'border-red-500/40 bg-red-950/90 text-red-100';
    case 'success':
      return 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100';
    default:
      return 'border-line bg-panel/95 text-ink';
  }
}

/** Fixed bottom toast — does not affect header/canvas layout. */
export default function StatusToast({ message, kind = 'info', onDismiss }: StatusToastProps) {
  useEffect(() => {
    if (!message) return;
    const isError = kind === 'error';
    const delay = isError ? 8000 : 4000;
    const timer = setTimeout(onDismiss, delay);
    return () => clearTimeout(timer);
  }, [message, kind, onDismiss]);

  if (!message) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div
        role="status"
        className={`pointer-events-auto flex max-w-lg items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl shadow-black/40 backdrop-blur-sm ${kindStyles(kind)}`}
      >
        <p className="flex-1 leading-snug">{message}</p>
        <button
          type="button"
          className="shrink-0 text-xs opacity-60 transition-opacity hover:opacity-100"
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
