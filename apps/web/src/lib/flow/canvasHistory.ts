import { useCallback, useRef } from 'react';
import type { Edge } from '@xyflow/react';
import type { CanvasNode } from './convert';

const MAX_HISTORY = 50;

export interface CanvasSnapshot {
  nodes: CanvasNode[];
  edges: Edge[];
}

function cloneSnapshot(nodes: CanvasNode[], edges: Edge[]): CanvasSnapshot {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
  };
}

export function useCanvasHistory(
  getSnapshot: () => CanvasSnapshot,
  applySnapshot: (snapshot: CanvasSnapshot) => void,
) {
  const pastRef = useRef<CanvasSnapshot[]>([]);
  const futureRef = useRef<CanvasSnapshot[]>([]);
  const applyingRef = useRef(false);
  const batchPushRef = useRef(false);

  const pushHistory = useCallback(() => {
    if (applyingRef.current) return;
    const { nodes, edges } = getSnapshot();
    pastRef.current = [
      ...pastRef.current.slice(-(MAX_HISTORY - 1)),
      cloneSnapshot(nodes, edges),
    ];
    futureRef.current = [];
  }, [getSnapshot]);

  /** Coalesce node+edge removes (and similar) that land in the same tick. */
  const pushHistoryOnce = useCallback(() => {
    if (batchPushRef.current) return;
    batchPushRef.current = true;
    pushHistory();
    queueMicrotask(() => {
      batchPushRef.current = false;
    });
  }, [pushHistory]);

  const undo = useCallback(() => {
    const previous = pastRef.current.pop();
    if (!previous) return false;

    const { nodes, edges } = getSnapshot();
    futureRef.current.push(cloneSnapshot(nodes, edges));
    applyingRef.current = true;
    applySnapshot(previous);
    applyingRef.current = false;
    return true;
  }, [getSnapshot, applySnapshot]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return false;

    const { nodes, edges } = getSnapshot();
    pastRef.current.push(cloneSnapshot(nodes, edges));
    applyingRef.current = true;
    applySnapshot(next);
    applyingRef.current = false;
    return true;
  }, [getSnapshot, applySnapshot]);

  return {
    pushHistory,
    pushHistoryOnce,
    undo,
    redo,
    isApplyingHistory: applyingRef,
  };
}
