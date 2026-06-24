'use client';

import { useCallback } from 'react';
import type { NodeProps } from '@xyflow/react';
import { getPortsForNode } from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import {
  allAssetUrlsFromOutput,
  firstAssetUrlFromOutput,
  readWorkflowInterface,
} from '@/lib/flow/nestedWorkflowOutput';
import { downloadAssetUrlWithDefaultName } from '@/lib/assets/download';
import { useNodeGenerations } from '@/hooks/useNodeGenerations';
import { MediaRunButton, NodeCard } from '../NodeCard';
import { GenerationHistoryControls } from '../GenerationHistoryControls';
import { NestedWorkflowOutputBody } from '../NestedWorkflowOutputBody';
import {
  STANDARD_MEDIA_PROPS,
  SubworkflowIcon,
  UtilityMediaTitle,
  UtilityMediaToolbar,
} from '../UtilityMediaChrome';
import { useCanvasApi } from '../context';

/** Nested workflow — a published version dropped in as a node. */
export default function SubworkflowNode(props: NodeProps<CanvasNode>) {
  const { statuses } = useCanvasApi();
  const params = props.data.params;
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const name = typeof params.name === 'string' ? params.name : 'Workflow';
  const version = params.version;
  const iface = readWorkflowInterface(params);

  const {
    output,
    items,
    count,
    position,
    canPrev,
    canNext,
    goPrev,
    goNext,
    deleteCurrent,
    clearAll,
  } = useNodeGenerations(props.id, params);

  const runStatus = statuses[props.id]?.status;
  const isRunning = runStatus === 'running' || runStatus === 'pending';
  const progress = statuses[props.id]?.output?._progress as { message?: string } | undefined;

  const downloadCurrent = useCallback(async () => {
    const urls = allAssetUrlsFromOutput(output);
    if (urls.length === 0) {
      const single = firstAssetUrlFromOutput(output);
      if (single) await downloadAssetUrlWithDefaultName(single, name, '.png');
      return;
    }
    for (let i = 0; i < urls.length; i++) {
      await downloadAssetUrlWithDefaultName(urls[i]!, `${name}-${i + 1}`, '.png');
    }
  }, [output, name]);

  const downloadAll = useCallback(async () => {
    for (let g = 0; g < items.length; g++) {
      const urls = allAssetUrlsFromOutput(items[g]?.output);
      if (urls.length === 0) continue;
      for (let i = 0; i < urls.length; i++) {
        await downloadAssetUrlWithDefaultName(urls[i]!, `${name}-run${g + 1}-${i + 1}`, '.png');
      }
    }
  }, [items, name]);

  return (
    <NodeCard
      nodeId={props.id}
      title={name}
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          nodeId={props.id}
          icon={<SubworkflowIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label={name}
        />
      }
      overlay={
        count > 0 ? (
          <div className="pointer-events-none absolute inset-0">
            <GenerationHistoryControls
              variant="overlay"
              count={count}
              position={position}
              canPrev={canPrev}
              canNext={canNext}
              onPrev={goPrev}
              onNext={goNext}
              onDeleteCurrent={deleteCurrent}
              onClearAll={clearAll}
              onDownloadCurrent={() => void downloadCurrent()}
              onDownloadAll={() => void downloadAll()}
            />
          </div>
        ) : undefined
      }
      bottomBar={
        <UtilityMediaToolbar>
          <span className="text-[11px] text-white/50">
            Nested workflow{version ? ` · v${version}` : ''}
          </span>
          <div className="ml-auto">
            <MediaRunButton nodeId={props.id} />
          </div>
        </UtilityMediaToolbar>
      }
    >
      <NestedWorkflowOutputBody
        workflowName={name}
        ifaceOutputs={iface.outputs}
        output={output}
        isRunning={isRunning}
        progressMessage={progress?.message}
      />
    </NodeCard>
  );
}
