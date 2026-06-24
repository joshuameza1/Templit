'use client';

import { useCallback } from 'react';
import {
  buildNodeAssetParams,
  clearNodeAssetParams,
  type MediaAssetKind,
  type NodeStoredAsset,
} from '@templit/schema';
import { useCanvasApi } from '@/components/canvas/context';

export function useNodeAsset(
  nodeId: string,
  params: Record<string, unknown>,
  expectedKind: MediaAssetKind,
) {
  const { updateParams } = useCanvasApi();

  const setAsset = useCallback(
    (asset: NodeStoredAsset | null) => {
      if (!asset) {
        updateParams(nodeId, clearNodeAssetParams());
        return;
      }
      if (asset.kind !== expectedKind) return;
      updateParams(nodeId, {
        ...clearNodeAssetParams(),
        ...buildNodeAssetParams(asset),
      });
    },
    [nodeId, updateParams, expectedKind],
  );

  return { setAsset };
}
