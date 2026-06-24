'use client';

import { Fragment, useEffect, useMemo, useState, type DragEvent } from 'react';
import { useStore, useUpdateNodeInternals } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import {
  orderHubBindings,
  portColor,
  portTypeLabel,
  readWorkflowHubBindings,
  workflowInputsHubBindings,
  workflowOutputsHubBindings,
  type PortSpec,
  type PortTypeId,
  type WorkflowHubBinding,
} from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { docTypeOf, flowToDoc } from '@/lib/flow/convert';
import { INDEXED_BODY_PADDING_Y, INDEXED_ROW_GAP, INDEXED_ROWS_MARGIN_TOP, INDEXED_ROW_HEIGHT } from '@/lib/flow/nodeLayout';
import { NodeCard } from '../NodeCard';
import { useCanvasApi } from '../context';

const HUB_WIDTH = 280;

const HUB_BINDING_TYPES: PortTypeId[] = [
  'string',
  'string[]',
  'integer',
  'integer[]',
  'boolean',
  'boolean[]',
  'image',
  'image[]',
  'video',
  'video[]',
  'audio',
  'audio[]',
];

function DragHandle({ onDragStart, onDragEnd }: { onDragStart: (e: DragEvent) => void; onDragEnd: () => void }) {
  return (
    <button
      type="button"
      className="nodrag flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded text-white/30 hover:bg-white/10 hover:text-white/55 active:cursor-grabbing"
      draggable
      aria-label="Drag to reorder"
      onDragStart={(e) => {
        e.stopPropagation();
        onDragStart(e);
      }}
      onDragEnd={(e) => {
        e.stopPropagation();
        onDragEnd();
      }}
    >
      <svg viewBox="0 0 8 8" className="h-2.5 w-2.5" aria-hidden>
        <circle cx="2.5" cy="2.5" r="1" fill="currentColor" />
        <circle cx="5.5" cy="2.5" r="1" fill="currentColor" />
        <circle cx="2.5" cy="5.5" r="1" fill="currentColor" />
        <circle cx="5.5" cy="5.5" r="1" fill="currentColor" />
      </svg>
    </button>
  );
}

function DropInsertLine() {
  return <div className="templit-hub-drop-line" aria-hidden />;
}

function BindingRow({
  binding,
  displayName,
  kind,
  isDragging,
  onUpdate,
  onRemove,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: {
  binding: WorkflowHubBinding;
  displayName: string;
  kind: 'input' | 'output';
  isDragging: boolean;
  onUpdate: (patch: Partial<WorkflowHubBinding>) => void;
  onRemove: () => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
}) {
  const typeColor = portColor(binding.type);
  const isInputHub = kind === 'input';

  return (
    <div
      className={`templit-hub-binding-row flex min-w-0 items-center gap-1 rounded transition-opacity${
        isDragging ? ' opacity-40' : ''
      }`}
      style={{ height: INDEXED_ROW_HEIGHT }}
      data-hub-binding={binding.portId}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <DragHandle onDragStart={onDragStart} onDragEnd={onDragEnd} />
      <input
        className="nodrag min-w-0 flex-1 rounded bg-white/[0.06] px-1.5 text-[12px] text-white outline-none ring-1 ring-white/10 placeholder:text-white/30 focus:ring-white/25"
        placeholder="Variable name"
        value={displayName}
        onChange={(e) => onUpdate({ name: e.target.value })}
      />
      {isInputHub ? (
        <select
          className="nodrag max-w-[5.5rem] shrink-0 rounded border border-white/10 bg-[#1a1a1f] px-1 py-px text-[10px] font-medium leading-none text-white outline-none focus:border-white/25"
          style={{ color: typeColor }}
          value={binding.type}
          title="Data type"
          onChange={(e) => onUpdate({ type: e.target.value as WorkflowHubBinding['type'] })}
        >
          {HUB_BINDING_TYPES.map((type) => (
            <option key={type} value={type}>
              {portTypeLabel(type)}
            </option>
          ))}
        </select>
      ) : (
        <span
          className="nodrag shrink-0 rounded border px-1.5 py-px text-[10px] font-medium leading-none"
          style={{ borderColor: `${typeColor}66`, color: typeColor }}
          title={`Type: ${portTypeLabel(binding.type)}`}
        >
          {portTypeLabel(binding.type)}
        </span>
      )}
      {isInputHub && (
        <button
          type="button"
          className={`nodrag shrink-0 rounded px-1.5 py-px text-[10px] leading-none transition ${
            binding.required
              ? 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-400/30'
              : 'bg-white/5 text-white/40 ring-1 ring-white/10 hover:text-white/60'
          }`}
          onClick={() => onUpdate({ required: !binding.required })}
          title={binding.required ? 'Required input' : 'Optional input'}
        >
          {binding.required ? 'Req' : 'Opt'}
        </button>
      )}
      <button
        type="button"
        className="nodrag flex h-5 w-5 shrink-0 items-center justify-center rounded text-white/35 hover:bg-white/10 hover:text-white/80"
        aria-label="Remove binding"
        onClick={onRemove}
      >
        ×
      </button>
    </div>
  );
}

function WorkflowHubNode({
  props,
  kind,
}: {
  props: NodeProps<CanvasNode>;
  kind: 'input' | 'output';
}) {
  const { updateParams, removeWorkflowHubBinding } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const [dragPortId, setDragPortId] = useState<string | null>(null);
  const [dropInsertIndex, setDropInsertIndex] = useState<number | null>(null);

  const edges = useStore((s) => s.edges);
  const nodes = useStore((s) => s.nodes);

  const bindings = useMemo(() => {
    const doc = flowToDoc(nodes as CanvasNode[], edges);
    const instance = {
      id: props.id,
      type: props.type,
      position: { x: 0, y: 0 },
      params: props.data.params,
    };
    return kind === 'input'
      ? workflowInputsHubBindings(instance, doc)
      : workflowOutputsHubBindings(instance, doc);
  }, [props.id, props.type, props.data.params, nodes, edges, kind]);

  const storedBindings = useMemo(() => readWorkflowHubBindings(props.data.params), [props.data.params]);

  const storedNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of storedBindings) {
      map.set(b.portId, b.name);
    }
    return map;
  }, [storedBindings]);

  const storedTypes = useMemo(() => {
    const map = new Map<string, PortTypeId>();
    for (const b of storedBindings) {
      map.set(b.portId, b.type);
    }
    return map;
  }, [storedBindings]);

  const bindingPortOrder = bindings.map((b) => b.portId).join(',');

  const ports: PortSpec[] = useMemo(
    () =>
      bindings.map((b) => ({
        id: b.portId,
        label: storedNames.get(b.portId)?.trim() || (kind === 'input' ? 'Input' : 'Output'),
        type: kind === 'input' ? (storedTypes.get(b.portId) ?? b.type) : b.type,
        required: kind === 'input' ? b.required : true,
      })),
    [bindings, kind, storedNames, storedTypes],
  );

  useEffect(() => {
    updateNodeInternals(props.id);
  }, [bindings.length, bindingPortOrder, props.id, updateNodeInternals]);

  const isInputHub = kind === 'input';
  const title = isInputHub ? 'Workflow Inputs' : 'Workflow Outputs';
  const hubClass = isInputHub ? 'templit-workflow-hub--inputs' : 'templit-workflow-hub--outputs';
  const docType = docTypeOf(props);

  const persistBindings = (ordered: WorkflowHubBinding[]) => {
    updateParams(props.id, {
      bindings: ordered.map((b) => ({
        portId: b.portId,
        name: b.name,
        type: b.type,
        required: b.required,
      })),
    });
  };

  const mergedBindings = useMemo(
    () =>
      bindings.map((b) => {
        const saved = storedBindings.find((s) => s.portId === b.portId);
        return {
          ...b,
          name: saved?.name ?? b.name,
          type: isInputHub ? (saved?.type ?? b.type) : b.type,
          required: saved?.required ?? b.required,
        };
      }),
    [bindings, storedBindings, isInputHub],
  );

  const updateBinding = (portId: string, patch: Partial<WorkflowHubBinding>) => {
    const next = storedBindings.map((b) => (b.portId === portId ? { ...b, ...patch } : b));
    const merged = mergedBindings.map((b) => {
      const saved = next.find((n) => n.portId === b.portId);
      return saved ? { ...b, ...saved } : b;
    });
    persistBindings(orderHubBindings(next, merged));
  };

  const moveBindingToIndex = (fromPortId: string, insertIndex: number) => {
    const ordered = orderHubBindings(storedBindings, mergedBindings);
    const fromIndex = ordered.findIndex((b) => b.portId === fromPortId);
    if (fromIndex < 0) return;
    let targetIndex = Math.max(0, Math.min(insertIndex, ordered.length));
    if (fromIndex < targetIndex) targetIndex -= 1;
    if (fromIndex === targetIndex) return;
    const next = [...ordered];
    const [item] = next.splice(fromIndex, 1);
    next.splice(targetIndex, 0, item!);
    persistBindings(next);
  };

  const clearDrag = () => {
    setDragPortId(null);
    setDropInsertIndex(null);
  };

  const handleRowDragOver = (e: DragEvent, index: number) => {
    if (!dragPortId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const insertBefore = e.clientY < rect.top + rect.height / 2;
    setDropInsertIndex(insertBefore ? index : index + 1);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const fromId = dragPortId ?? e.dataTransfer.getData('text/plain');
    if (fromId && dropInsertIndex !== null) moveBindingToIndex(fromId, dropInsertIndex);
    clearDrag();
  };

  return (
    <div
      className={`templit-workflow-hub ${hubClass}`}
      data-templit-workflow-hub=""
      data-node-id={props.id}
    >
      <NodeCard
        nodeId={props.id}
        docType={docType}
        title={title}
        inputs={isInputHub ? [] : ports}
        outputs={isInputHub ? ports : []}
        portsMinimal
        width={HUB_WIDTH}
        inputPortRowLayout={isInputHub ? 'default' : 'indexed'}
        outputPortRowLayout={isInputHub ? 'indexed' : 'default'}
        bodyClassName="px-3 pb-3"
      >
        <div style={{ paddingTop: INDEXED_BODY_PADDING_Y }}>
          {bindings.length === 0 ? (
            <p className="py-4 text-center text-[11px] text-white/35">
              Drop a wire here to add {isInputHub ? 'an input' : 'an output'}
            </p>
          ) : (
            <div
              className="flex flex-col"
              style={{ marginTop: INDEXED_ROWS_MARGIN_TOP, gap: INDEXED_ROW_GAP }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDropInsertIndex(null);
                }
              }}
            >
              {mergedBindings.map((binding, index) => (
                <Fragment key={binding.portId}>
                  {dragPortId && dropInsertIndex === index && <DropInsertLine />}
                  <BindingRow
                    kind={kind}
                    binding={binding}
                    displayName={storedNames.get(binding.portId) ?? ''}
                    isDragging={dragPortId === binding.portId}
                    onUpdate={(patch) => updateBinding(binding.portId, patch)}
                    onRemove={() => removeWorkflowHubBinding(props.id, binding.portId)}
                    onDragStart={(e) => {
                      setDragPortId(binding.portId);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', binding.portId);
                    }}
                    onDragEnd={clearDrag}
                    onDragOver={(e) => handleRowDragOver(e, index)}
                    onDrop={handleDrop}
                  />
                </Fragment>
              ))}
              {dragPortId && dropInsertIndex === mergedBindings.length && <DropInsertLine />}
            </div>
          )}
        </div>
      </NodeCard>
    </div>
  );
}

export function WorkflowInputsHubNode(props: NodeProps<CanvasNode>) {
  return <WorkflowHubNode props={props} kind="input" />;
}

export function WorkflowOutputsHubNode(props: NodeProps<CanvasNode>) {
  return <WorkflowHubNode props={props} kind="output" />;
}
