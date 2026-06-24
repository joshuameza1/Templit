'use client';

import { useCallback } from 'react';
import type { NodeProps } from '@xyflow/react';
import { getPortsForNode } from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import { MEDIA_OVERLAY_ICON_BTN } from '../MediaControlPill';
import { useCanvasApi } from '../context';
import { MediaPromptInput, usePromptMediaConsumer } from '../MediaPromptInput';
import { NodeCard } from '../NodeCard';
import {
  STANDARD_MEDIA_PROPS,
  TextIcon,
  UtilityMediaTitle,
} from '../UtilityMediaChrome';

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect x="5.5" y="5.5" width="7.5" height="8.5" rx="1.2" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M4.5 10.5h-1a1.5 1.5 0 0 1-1.5-1.5v-6a1.5 1.5 0 0 1 1.5-1.5h6a1.5 1.5 0 0 1 1.5 1.5v1"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Text — utility node where users type prompts, templates, labels. */
export default function TextNode(props: NodeProps<CanvasNode>) {
  const { updateParams, isNodeLocked } = useCanvasApi();
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const value = typeof props.data.params.value === 'string' ? props.data.params.value : '';
  const mediaConsumerId = usePromptMediaConsumer(props.id);
  const editable = !isNodeLocked(props.id);

  const placeholder = mediaConsumerId
    ? 'Describe the prompt… type @ to reference canvas media'
    : 'Type here… connect to an Image or Video Generator prompt port';

  const copyText = useCallback(async () => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Fallback for environments without clipboard API access.
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  }, [value]);

  return (
    <NodeCard
      nodeId={props.id}
      title="Text"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaPromptPinned
      mediaTitle={
        <UtilityMediaTitle
          nodeId={props.id}
          icon={<TextIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Text"
        />
      }
      overlay={
        <div className="pointer-events-auto absolute right-2.5 top-2.5 z-10 flex gap-1">
          <button
            type="button"
            className={MEDIA_OVERLAY_ICON_BTN}
            disabled={!value.trim()}
            onClick={() => void copyText()}
            aria-label="Copy text"
            title="Copy text"
          >
            <CopyIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      }
      mediaPrompt={
        <MediaPromptInput
          nodeId={props.id}
          referenceNodeId={mediaConsumerId ?? undefined}
          value={value}
          readOnly={!editable}
          placeholder={placeholder}
          onChange={(text) => updateParams(props.id, { value: text })}
        />
      }
    />
  );
}
