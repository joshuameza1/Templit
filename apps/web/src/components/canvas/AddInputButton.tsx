'use client';

import { useCanvasApi } from './context';

export function AddInputButton({
  nodeId,
  nodeType,
  onAdd,
  variant = 'default',
}: {
  nodeId: string;
  nodeType: string;
  onAdd: () => void;
  variant?: 'default' | 'media';
}) {
  const { connecting, getAddInputHighlight } = useCanvasApi();
  const highlight = connecting ? getAddInputHighlight(nodeId, nodeType) : 'none';

  const mediaClass =
    'nodrag shrink-0 rounded-full border border-white/25 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white';
  const defaultClass = `nodrag text-xs transition-colors hover:text-ink ${
    highlight === 'compatible' ? 'templit-add-input-compatible text-accent' : 'text-ink-dim'
  }`;

  return (
    <button
      type="button"
      className={variant === 'media' ? mediaClass : defaultClass}
      data-templit-add-input
      data-node-id={nodeId}
      data-node-type={nodeType}
      onClick={onAdd}
    >
      + Add input
    </button>
  );
}
