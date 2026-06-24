'use client';

import { useMemo } from 'react';
import {
  listWorkflowBindings,
  type WorkflowIOBinding,
  type WorkflowPublishIssue,
} from '@templit/schema';
import type { ExposablePort } from '@/lib/flow/workflowSetup';

export type WorkflowSetupMode = 'input' | 'output' | null;

interface WorkflowSetupPanelProps {
  open: boolean;
  mode: WorkflowSetupMode;
  bindings: WorkflowIOBinding[];
  publishIssues: WorkflowPublishIssue[];
  pendingPorts: ExposablePort[] | null;
  onClose: () => void;
  onStartSelect: (mode: 'input' | 'output') => void;
  onCancelSelect: () => void;
  onPickPort: (port: ExposablePort) => void;
  onCancelPickPort: () => void;
  onUpdateBinding: (
    ioNodeId: string,
    patch: { name?: string; required?: boolean },
  ) => void;
  onRemoveBinding: (ioNodeId: string) => void;
  onFocusBinding: (ioNodeId: string) => void;
  onPublish: () => void;
  publishing?: boolean;
}

function BindingRow({
  binding,
  accent,
  onUpdate,
  onRemove,
  onFocus,
}: {
  binding: WorkflowIOBinding;
  accent: 'input' | 'output';
  onUpdate: (patch: { name?: string; required?: boolean }) => void;
  onRemove: () => void;
  onFocus: () => void;
}) {
  const wired = Boolean(binding.boundNodeId && binding.boundPortId);
  const dotClass = accent === 'input' ? 'bg-orange-400' : 'bg-emerald-400';

  return (
    <div
      className={`rounded-lg border bg-[#1a1a1f] p-3 ${
        wired ? 'border-white/10' : 'border-amber-500/35'
      }`}
    >
      <div className="mb-2 flex items-start gap-2">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
        <div className="min-w-0 flex-1">
          <input
            className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-white outline-none focus:border-white/25"
            placeholder="Port name"
            value={binding.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
          />
          <p className="mt-1 text-[11px] text-white/40">
            {binding.type}
            {wired ? ` · wired to ${binding.boundPortId}` : ' · not connected'}
          </p>
        </div>
        <button
          type="button"
          className="shrink-0 rounded-md px-2 py-1 text-[11px] text-white/45 hover:bg-white/5 hover:text-white/70"
          onClick={onFocus}
        >
          Focus
        </button>
        <button
          type="button"
          className="shrink-0 rounded-md px-2 py-1 text-[11px] text-red-300/70 hover:bg-red-500/10 hover:text-red-300"
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      <label className="flex items-center gap-2 text-[11px] text-white/55">
        <input
          type="checkbox"
          className="accent-[#c084fc]"
          checked={binding.required}
          onChange={(e) => onUpdate({ required: e.target.checked })}
        />
        Required
      </label>
    </div>
  );
}

export function WorkflowSetupPanel({
  open,
  mode,
  bindings,
  publishIssues,
  pendingPorts,
  onClose,
  onStartSelect,
  onCancelSelect,
  onPickPort,
  onCancelPickPort,
  onUpdateBinding,
  onRemoveBinding,
  onFocusBinding,
  onPublish,
  publishing = false,
}: WorkflowSetupPanelProps) {
  const inputs = useMemo(() => bindings.filter((b) => b.kind === 'input'), [bindings]);
  const outputs = useMemo(() => bindings.filter((b) => b.kind === 'output'), [bindings]);
  const canPublish = publishIssues.length === 0 && inputs.length > 0 && outputs.length > 0;

  if (!open) return null;

  return (
    <aside className="absolute right-0 top-0 z-40 flex h-full w-[min(100%,22rem)] flex-col border-l border-line bg-[#121216]/95 shadow-2xl backdrop-blur-md">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <button
          type="button"
          className="rounded-md p-1 text-white/50 hover:bg-white/5 hover:text-white/80"
          onClick={onClose}
          aria-label="Close"
        >
          ←
        </button>
        <h2 className="flex-1 text-sm font-medium text-white">Create workflow</h2>
        <button
          type="button"
          className="rounded-md p-1 text-white/50 hover:bg-white/5 hover:text-white/80"
          onClick={onClose}
          aria-label="Close panel"
        >
          ×
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <h3 className="text-base font-semibold text-white">Define your inputs and outputs</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-white/50">
          Click nodes on the canvas to expose their ports as workflow inputs or outputs.
        </p>

        <div className="mt-3 rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2.5 text-[12px] text-white/55">
          <span className="font-medium text-white/70">Quick tip:</span> Give inputs and outputs clear
          names — that is what users see when they run or nest this workflow.
        </div>

        {pendingPorts && pendingPorts.length > 0 && (
          <div className="mt-4 rounded-lg border border-violet-500/30 bg-violet-950/30 p-3">
            <p className="text-[12px] font-medium text-violet-200">Choose a port</p>
            <div className="mt-2 flex flex-col gap-1.5">
              {pendingPorts.map((port) => (
                <button
                  key={`${port.nodeId}:${port.portId}`}
                  type="button"
                  className="rounded-md border border-white/10 bg-black/30 px-3 py-2 text-left text-[12px] text-white/80 hover:border-violet-400/40 hover:bg-violet-500/10"
                  onClick={() => onPickPort(port)}
                >
                  <span className="font-medium">{port.label}</span>
                  <span className="ml-2 text-white/40">{port.type}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mt-2 text-[11px] text-white/45 hover:text-white/70"
              onClick={onCancelPickPort}
            >
              Cancel
            </button>
          </div>
        )}

        <section className="mt-6">
          <div className="mb-2 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-orange-400" />
            <span className="text-[11px] font-semibold tracking-wide text-orange-300/90">INPUTS</span>
            {mode === 'input' ? (
              <button
                type="button"
                className="ml-auto rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-black"
                onClick={onCancelSelect}
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                className="ml-auto rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/5"
                onClick={() => onStartSelect('input')}
              >
                + Add input
              </button>
            )}
          </div>

          {mode === 'input' && !pendingPorts && (
            <div className="mb-3 rounded-lg border border-dashed border-orange-400/50 bg-orange-500/5 px-3 py-4 text-center text-[12px] text-orange-200/80">
              Select a node on the canvas to add it as an input
            </div>
          )}

          <div className="flex flex-col gap-2">
            {inputs.map((binding) => (
              <BindingRow
                key={binding.ioNodeId}
                binding={binding}
                accent="input"
                onUpdate={(patch) => onUpdateBinding(binding.ioNodeId, patch)}
                onRemove={() => onRemoveBinding(binding.ioNodeId)}
                onFocus={() => onFocusBinding(binding.ioNodeId)}
              />
            ))}
            {inputs.length === 0 && mode !== 'input' && (
              <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-[12px] text-white/35">
                No inputs yet
              </div>
            )}
          </div>
        </section>

        <section className="mt-6">
          <div className="mb-2 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-[11px] font-semibold tracking-wide text-emerald-300/90">OUTPUTS</span>
            {mode === 'output' ? (
              <button
                type="button"
                className="ml-auto rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-black"
                onClick={onCancelSelect}
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                className="ml-auto rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/5"
                onClick={() => onStartSelect('output')}
              >
                + Add output
              </button>
            )}
          </div>

          {mode === 'output' && !pendingPorts && (
            <div className="mb-3 rounded-lg border border-dashed border-emerald-400/50 bg-emerald-500/5 px-3 py-4 text-center text-[12px] text-emerald-200/80">
              Select a node on the canvas to add it as an output
            </div>
          )}

          <div className="flex flex-col gap-2">
            {outputs.map((binding) => (
              <BindingRow
                key={binding.ioNodeId}
                binding={binding}
                accent="output"
                onUpdate={(patch) => onUpdateBinding(binding.ioNodeId, patch)}
                onRemove={() => onRemoveBinding(binding.ioNodeId)}
                onFocus={() => onFocusBinding(binding.ioNodeId)}
              />
            ))}
            {outputs.length === 0 && mode !== 'output' && (
              <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-[12px] text-white/35">
                Add your first output
              </div>
            )}
          </div>
        </section>

        {publishIssues.length > 0 && (
          <div className="mt-6 rounded-lg border border-amber-500/30 bg-amber-950/25 px-3 py-2.5">
            <p className="text-[12px] font-medium text-amber-200">Before you can publish</p>
            <ul className="mt-1.5 space-y-1 text-[11px] text-amber-200/75">
              {publishIssues.map((issue, i) => (
                <li key={`${issue.code}-${i}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <footer className="border-t border-line p-4">
        <button
          type="button"
          className="btn btn-primary w-full py-2 text-sm disabled:opacity-40"
          disabled={!canPublish || publishing}
          onClick={onPublish}
        >
          {publishing ? 'Publishing…' : 'Publish workflow'}
        </button>
      </footer>
    </aside>
  );
}

export function useWorkflowBindings(doc: { nodes: unknown[]; edges: unknown[] } | null) {
  return useMemo(() => {
    if (!doc) return [];
    return listWorkflowBindings(doc as Parameters<typeof listWorkflowBindings>[0]);
  }, [doc]);
}
