import type { PortTypeId } from './ports';

/** Ephemeral handle id for the hub drop zone (not a persisted binding). */
export const WORKFLOW_HUB_DROP_PORT = '_drop';
/** @deprecated Use WORKFLOW_HUB_DROP_PORT */
export const WORKFLOW_HUB_NEW_PORT = WORKFLOW_HUB_DROP_PORT;
export const WORKFLOW_INPUTS_HUB_TYPE = 'workflow-inputs';
export const WORKFLOW_OUTPUTS_HUB_TYPE = 'workflow-outputs';

export interface WorkflowHubTarget {
  nodeId: string;
  portId: string;
}

export interface WorkflowHubBinding {
  portId: string;
  name: string;
  type: PortTypeId;
  required: boolean;
  testValue?: string;
  /** Inputs hub: graph ports fed by this workflow input. */
  targets?: WorkflowHubTarget[];
  /** Outputs hub: graph port collected as this workflow output. */
  boundNodeId?: string;
  boundPortId?: string;
}

function readBindingsRaw(params: Record<string, unknown>): WorkflowHubBinding[] {
  const raw = params.bindings;
  if (!Array.isArray(raw)) return [];
  const out: WorkflowHubBinding[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const portId = typeof row.portId === 'string' ? row.portId : '';
    const name = typeof row.name === 'string' ? row.name : '';
    const type = typeof row.type === 'string' ? row.type : 'string';
    if (!portId) continue;
    out.push({
      portId,
      name,
      type: type as PortTypeId,
      required: row.required !== false,
      testValue: typeof row.testValue === 'string' ? row.testValue : undefined,
    });
  }
  return out;
}

export function readWorkflowHubBindings(params: Record<string, unknown>): WorkflowHubBinding[] {
  return readBindingsRaw(params);
}

export function isWorkflowInputsHub(type: string): boolean {
  return type === WORKFLOW_INPUTS_HUB_TYPE;
}

export function isWorkflowOutputsHub(type: string): boolean {
  return type === WORKFLOW_OUTPUTS_HUB_TYPE;
}

export function isWorkflowHubType(type: string): boolean {
  return isWorkflowInputsHub(type) || isWorkflowOutputsHub(type);
}

export function nextWorkflowHubPortId(bindings: readonly WorkflowHubBinding[]): string {
  let max = 0;
  for (const b of bindings) {
    const n = Number(b.portId.split('_').pop()) || 0;
    if (n > max) max = n;
  }
  return `slot_${max + 1}`;
}

export function hubBindingsToParams(bindings: WorkflowHubBinding[]): Record<string, unknown> {
  return {
    bindings: bindings.map((b) => ({
      portId: b.portId,
      name: b.name,
      type: b.type,
      required: b.required,
      ...(b.testValue !== undefined ? { testValue: b.testValue } : {}),
    })),
  };
}

/** Preserve stored binding order; append bindings that only exist on the canvas. */
export function orderHubBindings(
  stored: readonly WorkflowHubBinding[],
  merged: readonly WorkflowHubBinding[],
): WorkflowHubBinding[] {
  const mergedByPort = new Map(merged.map((b) => [b.portId, b]));
  const ordered: WorkflowHubBinding[] = [];
  for (const b of stored) {
    const row = mergedByPort.get(b.portId);
    if (row) ordered.push(row);
  }
  for (const b of merged) {
    if (!ordered.some((o) => o.portId === b.portId)) ordered.push(b);
  }
  return ordered;
}
