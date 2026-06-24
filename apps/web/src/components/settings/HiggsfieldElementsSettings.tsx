'use client';

import { useState } from 'react';
import type { HiggsfieldElementRecord } from '@templit/schema';
import { parseHfElementImport } from '@templit/schema';
import { apiFetch } from '@/lib/supabase/client';
import { useHiggsfieldElements } from '@/hooks/useHiggsfieldElements';

interface HiggsfieldElementsSettingsProps {
  workspaceId: string | null;
  isAdmin: boolean;
}

export function HiggsfieldElementsSettings({
  workspaceId,
  isAdmin,
}: HiggsfieldElementsSettingsProps) {
  const { elements, loading, saveElements } = useHiggsfieldElements(workspaceId);
  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const addElement = async (resolvePreview: boolean) => {
    if (!workspaceId || !isAdmin) return;
    const parsed = parseHfElementImport(importText);
    if (!parsed) {
      setMessage('Paste @[Name](uuid) from Higgsfield, or a bare element UUID.');
      return;
    }
    if (parsed.kind === 'share-link') {
      setMessage(
        'Share links open the Elements panel in Higgsfield but do not expose id/name here — copy the element chip (@[Name](uuid)) from Cinema Studio instead.',
      );
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      let record: HiggsfieldElementRecord = {
        id: parsed.id,
        label: parsed.label === parsed.id ? 'Element' : parsed.label,
      };

      if (resolvePreview) {
        const res = await apiFetch('/api/higgsfield/elements/resolve', {
          method: 'POST',
          body: JSON.stringify({ id: record.id, label: record.label }),
        });
        const data = (await res.json()) as { element?: HiggsfieldElementRecord; error?: string };
        if (!res.ok) {
          setMessage(data.error ?? 'Could not resolve element from Higgsfield');
          return;
        }
        record = data.element ?? record;
      }

      const next = [...elements.filter((e) => e.id.toLowerCase() !== record.id.toLowerCase()), record];
      const ok = await saveElements(next);
      setMessage(ok ? `Added ${record.label}` : 'Failed to save element library');
      if (ok) setImportText('');
    } finally {
      setBusy(false);
    }
  };

  const removeElement = async (id: string) => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      await saveElements(elements.filter((e) => e.id !== id));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel mt-6 p-6">
      <h2 className="font-medium">Higgsfield Elements</h2>
      <p className="mt-1 text-sm text-ink-dim">
        Shared element library for @mentions in HF image prompts. Copy chips from{' '}
        <a
          href="https://higgsfield.ai/generate"
          className="text-ink underline underline-offset-2"
          target="_blank"
          rel="noreferrer"
        >
          Cinema Studio
        </a>{' '}
        as <code className="text-ink">@[BlackBear](uuid)</code>. Share links like{' '}
        <code className="text-ink">higgsfield.ai/s/…</code> only open the Elements view — use the
        chip copy instead.
      </p>

      {isAdmin ? (
        <div className="mt-4 space-y-3">
          <input
            className="input font-mono text-sm"
            placeholder="@[BlackBear](32148a9a-6b0c-4225-8f5d-fb11b92d21f1)"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-primary"
              disabled={busy || !importText.trim()}
              onClick={() => void addElement(false)}
            >
              Add (name only)
            </button>
            <button
              className="btn"
              disabled={busy || !importText.trim()}
              onClick={() => void addElement(true)}
              title="Fetches preview from Higgsfield; submits a small probe job (~1 credit)"
            >
              Add with preview
            </button>
          </div>
          <p className="text-xs text-ink-dim">
            &quot;Add with preview&quot; asks Higgsfield to resolve the element thumbnail (~1 image
            credit). Name-only is free if you already know the chip.
          </p>
        </div>
      ) : (
        <p className="mt-4 text-sm text-ink-dim">Only workspace admins can edit the element library.</p>
      )}

      {message && <p className="mt-3 text-sm text-ink-dim">{message}</p>}

      <ul className="mt-4 space-y-2">
        {loading && elements.length === 0 ? (
          <li className="text-sm text-ink-dim">Loading…</li>
        ) : elements.length === 0 ? (
          <li className="text-sm text-ink-dim">No elements saved yet.</li>
        ) : (
          elements.map((element) => (
            <li
              key={element.id}
              className="flex items-center gap-3 rounded-lg border border-line px-3 py-2"
            >
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-violet-500/15">
                {element.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={element.previewUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-violet-300">
                    {element.label.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{element.label}</p>
                <p className="truncate font-mono text-[11px] text-ink-dim">{element.id}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  className="btn text-xs"
                  disabled={busy}
                  onClick={() => void removeElement(element.id)}
                >
                  Remove
                </button>
              )}
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
