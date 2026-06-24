'use client';

import { useEffect } from 'react';
import { useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { getPortsForNode } from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { docTypeOf, toNodeInstance } from '@/lib/flow/convert';
import { AddInputButton } from '../AddInputButton';
import { useCanvasApi } from '../context';
import { NodeCard } from '../NodeCard';
import {
  CombineTextIcon,
  MakeArrayIcon,
  MEDIA_FIELD_CLASS,
  SplitArrayIcon,
  SplitTextIcon,
  STANDARD_MEDIA_PROPS,
  UtilityMediaBody,
  UtilityMediaEmpty,
  UtilityMediaTitle,
  UtilityMediaToolbar,
} from '../UtilityMediaChrome';

function formatItemCount(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const count = value.length;
  return `${count} item${count === 1 ? '' : 's'}`;
}

function splitItemText(item: unknown): string {
  if (item === undefined || item === null) return '';
  if (typeof item === 'string') return item;
  if (typeof item === 'number' || typeof item === 'boolean') return String(item);
  return String(item);
}

function IndexedTextRows({ items }: { items: readonly unknown[] }) {
  if (items.length === 0) return null;

  return (
    <div className="templit-utility-indexed-rows">
      {items.map((item, index) => {
        const text = splitItemText(item);
        return (
          <div key={index} className="templit-utility-indexed-row" title={text}>
            <span className="templit-utility-indexed-index">{index + 1}</span>
            <span className="templit-utility-indexed-value">{text || '\u00a0'}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CombineTextNode(props: NodeProps<CanvasNode>) {
  const { updateParams, getLiveOutput, liveGraphRevision } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const inputCount = Math.max(2, Number(props.data.params.inputCount) || 2);
  const separator = typeof props.data.params.separator === 'string' ? props.data.params.separator : '';
  const output = getLiveOutput(props.id, 'text');
  const preview = output !== undefined ? splitItemText(output) : undefined;
  const docType = docTypeOf(props);
  void liveGraphRevision;

  useEffect(() => {
    updateNodeInternals(props.id);
  }, [props.id, inputCount, updateNodeInternals]);

  return (
    <NodeCard
      nodeId={props.id}
      docType={docType}
      title="Combine Text"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          icon={<CombineTextIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Combine Text"
        />
      }
      bottomBar={
        <UtilityMediaToolbar>
          <span className="shrink-0 text-[11px] text-white/50">Separator</span>
          <input
            className={`${MEDIA_FIELD_CLASS} min-w-[4rem] flex-1 font-mono`}
            placeholder="empty, comma, \\n …"
            value={separator}
            onChange={(e) => updateParams(props.id, { separator: e.target.value })}
          />
          <AddInputButton
            nodeId={props.id}
            nodeType={docType}
            variant="media"
            onAdd={() => updateParams(props.id, { inputCount: inputCount + 1 })}
          />
        </UtilityMediaToolbar>
      }
    >
      {preview !== undefined ? (
        <UtilityMediaBody>
          <p className="templit-utility-media-content">{preview || '\u00a0'}</p>
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<CombineTextIcon className="h-10 w-10 text-white/15" />}>
          Connect inputs to see combined text
        </UtilityMediaEmpty>
      )}
    </NodeCard>
  );
}

export function SplitTextNode(props: NodeProps<CanvasNode>) {
  const { updateParams, getLiveOutput, liveGraphRevision } = useCanvasApi();
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const delimiter = typeof props.data.params.delimiter === 'string' ? props.data.params.delimiter : '\\n';
  const output = getLiveOutput(props.id, 'array');
  const items = Array.isArray(output) ? output : [];
  const itemCount = formatItemCount(output);
  void liveGraphRevision;

  return (
    <NodeCard
      nodeId={props.id}
      title="Split Text"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          icon={<SplitTextIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Split Text"
        />
      }
      bottomBar={
        <UtilityMediaToolbar>
          <span className="shrink-0 text-[11px] text-white/50">Split by</span>
          <input
            className={`${MEDIA_FIELD_CLASS} w-10 shrink-0 px-2 text-center font-mono`}
            placeholder="\\n"
            title="Delimiter (\\n, \\t, comma, …)"
            value={delimiter}
            onChange={(e) => updateParams(props.id, { delimiter: e.target.value })}
          />
          {itemCount && (
            <span className="ml-auto shrink-0 tabular-nums text-[11px] text-white/50">{itemCount}</span>
          )}
        </UtilityMediaToolbar>
      }
    >
      {items.length > 0 ? (
        <UtilityMediaBody>
          <IndexedTextRows items={items} />
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<SplitTextIcon className="h-10 w-10 text-white/15" />}>
          Connect text to split into items
        </UtilityMediaEmpty>
      )}
    </NodeCard>
  );
}

export function MakeArrayNode(props: NodeProps<CanvasNode>) {
  const { updateParams, getLiveOutput, liveGraphRevision } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const inputCount = Math.max(1, Number(props.data.params.inputCount) || 2);
  const output = getLiveOutput(props.id, 'array');
  const items = Array.isArray(output) ? output : [];
  const itemCount = formatItemCount(items);
  const docType = docTypeOf(props);
  void liveGraphRevision;

  useEffect(() => {
    updateNodeInternals(props.id);
  }, [props.id, inputCount, updateNodeInternals]);

  return (
    <NodeCard
      nodeId={props.id}
      docType={docType}
      title="Make Array"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          icon={<MakeArrayIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Make Array"
        />
      }
      bottomBar={
        <UtilityMediaToolbar>
          {itemCount && (
            <span className="shrink-0 tabular-nums text-[11px] text-white/50">{itemCount}</span>
          )}
          <AddInputButton
            nodeId={props.id}
            nodeType={docType}
            variant="media"
            onAdd={() => updateParams(props.id, { inputCount: inputCount + 1 })}
          />
        </UtilityMediaToolbar>
      }
    >
      {items.length > 0 ? (
        <UtilityMediaBody>
          <IndexedTextRows items={items} />
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<MakeArrayIcon className="h-10 w-10 text-white/15" />}>
          Connect inputs to build array
        </UtilityMediaEmpty>
      )}
    </NodeCard>
  );
}

export function SplitArrayNode(props: NodeProps<CanvasNode>) {
  const { updateParams, getLiveInput, pruneNodeOutputEdges, liveGraphRevision } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const baseNode = toNodeInstance({
    id: props.id,
    type: props.type,
    position: { x: 0, y: 0 },
    data: props.data,
  });
  const upstreamArray = getLiveInput(props.id, 'array');
  const items = Array.isArray(upstreamArray) ? upstreamArray : [];
  const liveCount = items.length;
  const storedCount = Number(props.data.params.itemCount) || 0;

  const nodeForPorts = { ...baseNode, params: { ...baseNode.params, itemCount: liveCount } };
  const ports = getPortsForNode(nodeForPorts);
  const itemCount = formatItemCount(items);
  void liveGraphRevision;

  useEffect(() => {
    if (storedCount === liveCount) return;
    updateParams(props.id, { itemCount: liveCount }, { recordHistory: false });
    pruneNodeOutputEdges(props.id, liveCount);
  }, [props.id, storedCount, liveCount, updateParams, pruneNodeOutputEdges]);

  useEffect(() => {
    updateNodeInternals(props.id);
  }, [props.id, liveCount, ports.outputs.length, updateNodeInternals]);

  return (
    <NodeCard
      nodeId={props.id}
      title="Split Array"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          icon={<SplitArrayIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Split Array"
        />
      }
      bottomBar={
        itemCount ? (
          <UtilityMediaToolbar>
            <span className="tabular-nums text-[11px] text-white/50">{itemCount}</span>
          </UtilityMediaToolbar>
        ) : undefined
      }
    >
      {items.length > 0 ? (
        <UtilityMediaBody>
          <IndexedTextRows items={items} />
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<SplitArrayIcon className="h-10 w-10 text-white/15" />}>
          Connect an array to split into outputs
        </UtilityMediaEmpty>
      )}
    </NodeCard>
  );
}
