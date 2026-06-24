'use client';

import { useCallback, useState } from 'react';
import { useCanvasApi } from './context';
import { MEDIA_CONTROL_HEIGHT } from './MediaControlPill';

const MAX_BATCH = 8;

interface MediaRunClusterProps {
  nodeId: string;
  batchCount: number;
  onBatchCountChange: (count: number) => void;
}

export function MediaRunCluster({ nodeId, batchCount, onBatchCountChange }: MediaRunClusterProps) {
  const { runNodes, isNodeLocked } = useCanvasApi();
  const disabled = isNodeLocked(nodeId);
  const [hovered, setHovered] = useState(false);
  const expanded = hovered || batchCount > 1;

  const changeCount = useCallback(
    (next: number) => {
      onBatchCountChange(next);
      if (next === 1) {
        (document.activeElement as HTMLElement | null)?.blur();
      }
    },
    [onBatchCountChange],
  );

  return (
    <div
      className={`media-run-cluster nodrag relative ${MEDIA_CONTROL_HEIGHT} w-6 shrink-0`}
      data-expanded={expanded ? 'true' : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className={`media-run-cluster-popover absolute bottom-full left-1/2 z-0 flex flex-col items-center transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
          expanded ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        style={{
          transform: expanded ? 'translate(-50%, 0)' : 'translate(-50%, calc(100% + 0.375rem))',
        }}
        aria-hidden={!expanded}
      >
        <div className="flex w-6 flex-col items-center rounded-full border border-white/30 bg-black/40 py-0.5 backdrop-blur-sm">
          <button
            type="button"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[11px] leading-none text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
            disabled={disabled || batchCount >= MAX_BATCH}
            onClick={() => changeCount(Math.min(MAX_BATCH, batchCount + 1))}
            aria-label="More generations"
          >
            +
          </button>
          <span className="py-0.5 text-[10px] font-medium tabular-nums leading-none text-white/90">
            {batchCount}
          </span>
          <button
            type="button"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[11px] leading-none text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
            disabled={disabled || batchCount <= 1}
            onClick={() => changeCount(Math.max(1, batchCount - 1))}
            aria-label="Fewer generations"
          >
            −
          </button>
        </div>
        {/* Invisible bridge so the pointer can travel from the run button to the stepper */}
        <div className="h-2 w-6 shrink-0" aria-hidden />
      </div>

      <button
        type="button"
        className={`relative z-10 flex ${MEDIA_CONTROL_HEIGHT} w-6 items-center justify-center rounded-full bg-white text-[#111] transition-opacity duration-150 hover:bg-white/95 active:opacity-90 disabled:cursor-not-allowed disabled:opacity-40`}
        disabled={disabled}
        onClick={() => runNodes([nodeId])}
        aria-label={batchCount > 1 ? `Run ${batchCount} generations` : 'Run node'}
      >
        <svg viewBox="0 0 16 16" className="ml-0.5 h-2.5 w-2.5 fill-current" aria-hidden>
          <path d="M4 2.5v11l9-5.5-9-5.5z" />
        </svg>
      </button>
    </div>
  );
}
