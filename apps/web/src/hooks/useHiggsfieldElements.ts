'use client';

import { useCallback, useEffect, useState } from 'react';
import type { HiggsfieldElementRecord } from '@templit/schema';
import { apiFetch } from '@/lib/supabase/client';

export function useHiggsfieldElements(workspaceId: string | null) {
  const [elements, setElements] = useState<HiggsfieldElementRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!workspaceId) {
      setElements([]);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/higgsfield/elements?workspaceId=${workspaceId}`);
      if (res.ok) {
        const data = (await res.json()) as { elements?: HiggsfieldElementRecord[] };
        setElements(data.elements ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const saveElements = useCallback(
    async (next: HiggsfieldElementRecord[]) => {
      if (!workspaceId) return false;
      const res = await apiFetch('/api/higgsfield/elements', {
        method: 'PUT',
        body: JSON.stringify({ workspaceId, elements: next }),
      });
      if (res.ok) {
        const data = (await res.json()) as { elements?: HiggsfieldElementRecord[] };
        setElements(data.elements ?? next);
        return true;
      }
      return false;
    },
    [workspaceId],
  );

  return { elements, loading, refresh, saveElements };
}
