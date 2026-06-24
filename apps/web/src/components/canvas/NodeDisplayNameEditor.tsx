'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNodes } from '@xyflow/react';
import {
  getNodeDisplayName,
  NODE_DISPLAY_NAME_PARAM,
  sanitizeNodeDisplayNameInput,
} from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import { useCanvasApi } from './context';

interface NodeDisplayNameEditorProps {
  nodeId: string;
  className?: string;
  inputClassName?: string;
  icon?: React.ReactNode;
}

export function NodeDisplayNameEditor({
  nodeId,
  className = '',
  inputClassName = '',
  icon,
}: NodeDisplayNameEditorProps) {
  const nodes = useNodes();
  const { updateParams, isNodeLocked } = useCanvasApi();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const name = (() => {
    const node = nodes.find((n) => n.id === nodeId) as CanvasNode | undefined;
    if (!node) return '';
    const instances = nodes.map((n) => toNodeInstance(n as CanvasNode));
    return getNodeDisplayName(toNodeInstance(node), instances);
  })();

  useEffect(() => {
    if (!editing) setDraft(name);
  }, [name, editing]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  const commit = useCallback(() => {
    const next = sanitizeNodeDisplayNameInput(draft);
    if (next && next !== name) {
      updateParams(nodeId, { [NODE_DISPLAY_NAME_PARAM]: next });
    } else {
      setDraft(name);
    }
    setEditing(false);
  }, [draft, name, nodeId, updateParams]);

  const locked = isNodeLocked(nodeId);

  useEffect(() => {
    if (locked && editing) {
      setEditing(false);
      setDraft(name);
    }
  }, [locked, editing, name]);

  if (editing && !locked) {
    return (
      <span className={`nodrag inline-flex min-w-0 max-w-full items-center gap-1.5 ${className}`}>
        {icon && (
        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:block">
          {icon}
        </span>
      )}
        <input
          ref={inputRef}
          className={`min-w-0 max-w-full rounded border border-white/20 bg-black/40 px-1 py-0 text-[12px] font-medium text-ink outline-none focus:border-violet-400/60 ${inputClassName}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setDraft(name);
              setEditing(false);
            }
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        />
      </span>
    );
  }

  return (
    <span
      className={`nodrag inline-flex min-w-0 max-w-full cursor-text items-center gap-1.5 ${className}`}
      title="Double-click to rename"
      onDoubleClick={(e) => {
        if (locked) return;
        e.stopPropagation();
        setDraft(name);
        setEditing(true);
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {icon && (
        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:block">
          {icon}
        </span>
      )}
      <span className="truncate text-[12px] font-medium text-ink-dim">{name}</span>
    </span>
  );
}
