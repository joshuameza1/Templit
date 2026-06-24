'use client';

import type { NodeProps } from '@xyflow/react';
import { getPortsForNode, SCALAR_TYPES } from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import { useCanvasApi } from '../context';
import { NodeCard } from '../NodeCard';
import {
  MEDIA_FIELD_CLASS,
  STANDARD_MEDIA_PROPS,
  UtilityMediaBody,
  UtilityMediaEmpty,
  UtilityMediaTitle,
  UtilityMediaToolbar,
  WorkflowInputIcon,
  WorkflowOutputIcon,
} from '../UtilityMediaChrome';

const TYPE_OPTIONS = [...SCALAR_TYPES, ...SCALAR_TYPES.map((t) => `${t}[]`)];

function PortConfigToolbar({
  nodeId,
  params,
}: {
  nodeId: string;
  params: Record<string, unknown>;
}) {
  const { updateParams } = useCanvasApi();
  return (
    <UtilityMediaToolbar>
      <input
        className={`${MEDIA_FIELD_CLASS} min-w-[5rem] flex-1`}
        placeholder="Port name"
        value={typeof params.name === 'string' ? params.name : ''}
        onChange={(e) => updateParams(nodeId, { name: e.target.value })}
      />
      <select
        className={`${MEDIA_FIELD_CLASS} max-w-[5.5rem] shrink-0`}
        value={typeof params.type === 'string' ? params.type : 'string'}
        onChange={(e) => updateParams(nodeId, { type: e.target.value })}
      >
        {TYPE_OPTIONS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </UtilityMediaToolbar>
  );
}

/** Workflow Input — the published entry port (what the FCP plugin will feed). */
export function WorkflowInputNode(props: NodeProps<CanvasNode>) {
  const { updateParams } = useCanvasApi();
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const params = props.data.params;
  const testValue = typeof params.testValue === 'string' ? params.testValue : '';

  return (
    <NodeCard
      nodeId={props.id}
      title="Workflow Input"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          icon={<WorkflowInputIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Workflow Input"
        />
      }
      bottomBar={
        <div className="flex w-full flex-col gap-1.5">
          <PortConfigToolbar nodeId={props.id} params={params} />
          <UtilityMediaToolbar>
            <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-white/55">
              <input
                type="checkbox"
                className="nodrag accent-[#c084fc]"
                checked={params.required !== false}
                onChange={(e) => updateParams(props.id, { required: e.target.checked })}
              />
              Required
            </label>
            <input
              className={`${MEDIA_FIELD_CLASS} min-w-0 flex-1`}
              placeholder="Test value (text or URL)"
              value={testValue}
              onChange={(e) => updateParams(props.id, { testValue: e.target.value })}
            />
          </UtilityMediaToolbar>
        </div>
      }
    >
      {testValue.trim() ? (
        <UtilityMediaBody>
          <p className="templit-utility-media-content">{testValue}</p>
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<WorkflowInputIcon className="h-10 w-10 text-white/15" />}>
          Published workflow entry port
        </UtilityMediaEmpty>
      )}
    </NodeCard>
  );
}

/** Workflow Output — the published result port (e.g. the caption back to the NLE). */
export function WorkflowOutputNode(props: NodeProps<CanvasNode>) {
  const { updateParams, statuses } = useCanvasApi();
  const node = toNodeInstance({ id: props.id, type: props.type, position: { x: 0, y: 0 }, data: props.data });
  const ports = getPortsForNode(node);
  const params = props.data.params;
  const output = statuses[props.id]?.output;
  const value = output?.value;

  return (
    <NodeCard
      nodeId={props.id}
      title="Workflow Output"
      inputs={ports.inputs}
      outputs={ports.outputs}
      {...STANDARD_MEDIA_PROPS}
      mediaTitle={
        <UtilityMediaTitle
          icon={<WorkflowOutputIcon className="h-4 w-4 shrink-0 text-ink-dim" />}
          label="Workflow Output"
        />
      }
      bottomBar={
        <div className="flex w-full flex-col gap-1.5">
          <PortConfigToolbar nodeId={props.id} params={params} />
          <UtilityMediaToolbar>
            <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-white/55">
              <input
                type="checkbox"
                className="nodrag accent-[#c084fc]"
                checked={params.required !== false}
                onChange={(e) => updateParams(props.id, { required: e.target.checked })}
              />
              Required
            </label>
          </UtilityMediaToolbar>
        </div>
      }
    >
      {value !== undefined ? (
        <UtilityMediaBody>
          {typeof value === 'string' ? (
            <p className="templit-utility-media-content">{value}</p>
          ) : (
            <pre className="templit-utility-media-content">{JSON.stringify(value, null, 2)}</pre>
          )}
        </UtilityMediaBody>
      ) : (
        <UtilityMediaEmpty icon={<WorkflowOutputIcon className="h-10 w-10 text-white/15" />}>
          Published workflow result port
        </UtilityMediaEmpty>
      )}
    </NodeCard>
  );
}
