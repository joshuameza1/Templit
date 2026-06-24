'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { portColor, type PortTypeId } from '@templit/schema';
import type { NodeCatalogItem } from '@/lib/flow/nodeCatalog';

export interface NodeSearchMenuProps {
  open: boolean;
  x: number;
  y: number;
  items: NodeCatalogItem[];
  connectPortType?: PortTypeId | null;
  onSelect: (item: NodeCatalogItem) => void;
  onClose: () => void;
}

export default function NodeSearchMenu({
  open,
  x,
  y,
  items,
  connectPortType,
  onSelect,
  onClose,
}: NodeSearchMenuProps) {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHighlight(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open, connectPortType]);

  useEffect(() => {
    setHighlight((h) => Math.min(h, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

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

  if (!open) return null;

  const clampedX = Math.min(x, window.innerWidth - 320);
  const clampedY = Math.min(y, window.innerHeight - 360);

  const pick = (item: NodeCatalogItem) => {
    onSelect(item);
    onClose();
  };

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = filtered[highlight];
      if (item) pick(item);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onMouseDown={onClose} aria-hidden />
      <div
        className="node-search-menu panel fixed z-50 flex w-[300px] flex-col overflow-hidden shadow-2xl shadow-black/50"
        style={{ left: clampedX, top: clampedY }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-line px-3 py-2.5">
          <input
            ref={inputRef}
            className="input border-none bg-transparent px-0 py-0 text-sm focus:border-none"
            placeholder="Search nodes…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={onInputKeyDown}
          />
          {connectPortType && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-dim">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: portColor(connectPortType) }}
              />
              Compatible with <span className="font-mono text-ink">{connectPortType}</span>
            </p>
          )}
        </div>

        <div ref={listRef} className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 && (
            <p className="px-2 py-3 text-center text-xs text-ink-dim">No matching nodes</p>
          )}
          {filtered.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className={`flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors ${
                i === highlight ? 'bg-accent/15 text-ink' : 'text-ink hover:bg-card-2'
              }`}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => pick(item)}
            >
              <span className="text-sm font-medium">{item.label}</span>
              {item.description && (
                <span className="mt-0.5 text-[11px] text-ink-dim">{item.description}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
