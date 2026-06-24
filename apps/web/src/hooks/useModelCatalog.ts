'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ModelEntry } from '@templit/schema';
import { apiFetch } from '@/lib/supabase/client';

export function useModelCatalog(workspaceId: string | null, kind: 'text' | 'image' | 'video') {
  const [models, setModels] = useState<ModelEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [higgsfieldConfigured, setHiggsfieldConfigured] = useState(false);

  const reload = useCallback(async () => {
    if (!workspaceId) {
      setModels([]);
      setHiggsfieldConfigured(false);
      return;
    }

    setLoading(true);
    setError(null);

    const res = await apiFetch(`/api/models?workspaceId=${workspaceId}&kind=${kind}`);
    setLoading(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: 'Failed to load models' }));
      setError(data.error ?? 'Failed to load models');
      setModels([]);
      return;
    }

    const data = (await res.json()) as {
      models: ModelEntry[];
      higgsfieldConfigured?: boolean;
    };
    setModels(data.models ?? []);
    setHiggsfieldConfigured(Boolean(data.higgsfieldConfigured));
  }, [workspaceId, kind]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await reload();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  return {
    models,
    loading,
    error,
    higgsfieldConfigured,
    reload,
  };
}
