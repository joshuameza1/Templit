'use client';

import { Fragment, useLayoutEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react';
import { parsePortType, portColor, ROUTER_UNROUTED_COLOR, type PortSpec } from '@templit/schema';
import type { PortConnectHighlight } from '@/lib/flow/portHighlight';
import {
  HEADER_HEIGHT,
  HEADER_HEIGHT_WITH_SUBTITLE,
  INDEXED_BODY_PADDING_Y,
  INDEXED_ROW_GAP,
  INDEXED_ROW_HEIGHT,
  INDEXED_ROWS_MARGIN_TOP,
  indexedFirstRowCenterY,
  mediaPortColumnTop,
  PORT_GAP,
  PORT_LABEL_HANDLE_GAP,
  PORT_ROW_GAP,
  PORT_ROW_HEIGHT,
  PORT_SECTION_PADDING_TOP,
} from '@/lib/flow/nodeLayout';
import { useCanvasApi } from './context';
import { NodeDisplayNameEditor } from './NodeDisplayNameEditor';

function highlightClass(highlight: PortConnectHighlight): string {
  return highlight === 'none' ? '' : `templit-port-${highlight}`;
}

function portLabel(spec: PortSpec, unrouted = false) {
  const color = unrouted ? ROUTER_UNROUTED_COLOR : portColor(spec.type);
  const isArray = !unrouted && parsePortType(spec.type).isArray;
  return (
    <span
      className="inline-flex items-baseline gap-0.5 whitespace-nowrap font-mono text-[11px] leading-none"
      style={{ color }}
    >
      {isArray && <span className="opacity-70">[</span>}
      <span>{spec.label}</span>
      {isArray && <span className="opacity-70">]</span>}
      {spec.required ? '*' : ''}
    </span>
  );
}

function handleClass(spec: PortSpec, highlight: string): string {
  const isArray = parsePortType(spec.type).isArray;
  return [
    '!relative !left-0 !top-0 !translate-x-0 !translate-y-0 place-self-center',
    isArray ? 'templit-handle-array' : 'templit-handle-scalar',
    highlight,
  ]
    .filter(Boolean)
    .join(' ');
}

function handleColor(spec: PortSpec, unrouted: boolean): string {
  return unrouted ? ROUTER_UNROUTED_COLOR : portColor(spec.type);
}

function InputPortGrid({
  nodeId,
  ports,
  nodeDimmed,
  rowLayout = 'default',
  portsUnrouted = false,
  hidePortLabels = false,
}: {
  nodeId: string;
  ports: PortSpec[];
  nodeDimmed: boolean;
  rowLayout?: 'default' | 'indexed';
  portsUnrouted?: boolean;
  hidePortLabels?: boolean;
}) {
  const { getPortHighlight } = useCanvasApi();

  const indexed = rowLayout === 'indexed';
  const rowGap = indexed ? INDEXED_ROW_GAP : PORT_ROW_GAP;
  const rowHeight = indexed ? INDEXED_ROW_HEIGHT : PORT_ROW_HEIGHT;

  return (
    <div
      className="templit-port-grid grid shrink-0 items-center"
      style={{
        gridTemplateColumns: hidePortLabels ? 'auto' : 'max-content auto',
        columnGap: hidePortLabels ? 0 : PORT_LABEL_HANDLE_GAP,
        rowGap,
        gridAutoRows: `${rowHeight}px`,
      }}
    >
      {ports.map((spec, index) => {
        const highlight = nodeDimmed ? 'incompatible' : getPortHighlight(nodeId, spec.id, 'in', spec.type);
        const hl = highlightClass(highlight);

        return (
          <Fragment key={spec.id}>
            {!hidePortLabels && (
              <span
                className={`templit-port-label block text-right ${hl}`}
                style={
                  {
                    '--port-index': index,
                    '--port-reverse-index': ports.length - 1 - index,
                  } as React.CSSProperties
                }
              >
                {portLabel(spec, portsUnrouted)}
              </span>
            )}
            <Handle
              type="target"
              position={Position.Left}
              id={spec.id}
              className={handleClass(spec, hl)}
              style={{ borderColor: handleColor(spec, portsUnrouted) }}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

function OutputPortGrid({
  nodeId,
  ports,
  nodeDimmed,
  rowLayout = 'default',
  portsUnrouted = false,
  hidePortLabels = false,
}: {
  nodeId: string;
  ports: PortSpec[];
  nodeDimmed: boolean;
  rowLayout?: 'default' | 'indexed';
  portsUnrouted?: boolean;
  hidePortLabels?: boolean;
}) {
  const { getPortHighlight } = useCanvasApi();

  const indexed = rowLayout === 'indexed';
  const rowGap = indexed ? INDEXED_ROW_GAP : PORT_ROW_GAP;
  const rowHeight = indexed ? INDEXED_ROW_HEIGHT : PORT_ROW_HEIGHT;

  return (
    <div
      className="templit-port-grid grid shrink-0 items-center"
      style={{
        gridTemplateColumns: hidePortLabels ? 'auto' : 'auto max-content',
        columnGap: hidePortLabels ? 0 : PORT_LABEL_HANDLE_GAP,
        rowGap,
        gridAutoRows: `${rowHeight}px`,
      }}
    >
      {ports.map((spec, index) => {
        const highlight = nodeDimmed ? 'incompatible' : getPortHighlight(nodeId, spec.id, 'out', spec.type);
        const hl = highlightClass(highlight);

        return (
          <Fragment key={spec.id}>
            <Handle
              type="source"
              position={Position.Right}
              id={spec.id}
              className={handleClass(spec, hl)}
              style={{ borderColor: handleColor(spec, portsUnrouted) }}
            />
            {!hidePortLabels && (
              <span
                className={`templit-port-label block text-left ${hl}`}
                style={
                  {
                    '--port-index': index,
                    '--port-reverse-index': ports.length - 1 - index,
                  } as React.CSSProperties
                }
              >
                {portLabel(spec, portsUnrouted)}
              </span>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

export interface NodeCardProps {
  nodeId: string;
  /** Workflow document node type (for expandable-input compatibility). */
  docType?: string;
  title: string;
  subtitle?: string;
  /** Shown in the header row (e.g. live item count). */
  headerExtra?: React.ReactNode;
  inputs: PortSpec[];
  outputs: PortSpec[];
  /** Grey ports until a router learns its type from an upstream wire. */
  portsUnrouted?: boolean;
  /** Handle-only side ports (no external labels) — keeps layout stable. */
  portsMinimal?: boolean;
  width?: number;
  bodyClassName?: string;
  /** Align input ports to indexed line-item rows inside the body (outputs stay at top). */
  inputPortRowLayout?: 'default' | 'indexed';
  /** Align output ports to indexed line-item rows inside the body (inputs stay at top). */
  outputPortRowLayout?: 'default' | 'indexed';
  /** Filled preview layout — title above card, controls as hover overlays. */
  layout?: 'default' | 'media';
  /** Title row rendered above the card (media layout). */
  mediaTitle?: React.ReactNode;
  /** Inline renamable title for default header layout. */
  renameableTitleNodeId?: string;
  /** CSS aspect-ratio for the media card body. */
  fillAspectRatio?: number;
  /** Hover overlay slot (media layout). */
  overlay?: React.ReactNode;
  /** Bottom toolbar slot (media layout). */
  bottomBar?: React.ReactNode;
  /** Prompt / input docked at the bottom (media layout). */
  mediaPrompt?: React.ReactNode;
  /** Keep the media prompt visible and scrollable (text nodes). */
  mediaPromptPinned?: boolean;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Shared node shell — card defines the React Flow node bounds; ports float
 * outside via absolute positioning so side gutters stay interactive.
 */
export function NodeCard({
  nodeId,
  docType,
  title,
  subtitle,
  headerExtra,
  inputs,
  outputs,
  portsUnrouted = false,
  portsMinimal = false,
  width = 280,
  bodyClassName = 'px-3 py-3',
  inputPortRowLayout = 'default',
  outputPortRowLayout = 'default',
  layout = 'default',
  mediaTitle,
  renameableTitleNodeId,
  fillAspectRatio = 1,
  overlay,
  bottomBar,
  mediaPrompt,
  mediaPromptPinned = false,
  children,
  footer,
}: NodeCardProps) {
  const { statuses, connecting, isNodeFullyIncompatible, isNodeLocked } = useCanvasApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const status = statuses[nodeId]?.status;
  const locked = isNodeLocked(nodeId);
  const error = statuses[nodeId]?.error;
  const progress = statuses[nodeId]?.output?._progress as
    | { message?: string; value?: number; max?: number }
    | undefined;
  const isMedia = layout === 'media';
  const headerHeight = subtitle ? HEADER_HEIGHT_WITH_SUBTITLE : HEADER_HEIGHT;
  const headerOnly = !children && !footer && !isMedia;
  const centerPortsInHeader = headerOnly && portsMinimal;
  const indexedInputs = inputPortRowLayout === 'indexed';
  const indexedOutputs = outputPortRowLayout === 'indexed';
  const mediaCardHeight = width / fillAspectRatio;
  const defaultPortOffsetTop = headerHeight + PORT_SECTION_PADDING_TOP;
  const headerPortOffsetTop = (headerHeight - PORT_ROW_HEIGHT) / 2;
  const inputPortOffsetTop = isMedia
    ? mediaPortColumnTop(inputs.length, mediaCardHeight)
    : indexedInputs
      ? indexedFirstRowCenterY(headerHeight) - INDEXED_ROW_HEIGHT / 2
      : headerOnly
        ? headerPortOffsetTop
        : defaultPortOffsetTop;
  const outputPortOffsetTop = isMedia
    ? mediaPortColumnTop(outputs.length, mediaCardHeight)
    : indexedOutputs
      ? indexedFirstRowCenterY(headerHeight) - INDEXED_ROW_HEIGHT / 2
      : headerOnly
        ? headerPortOffsetTop
        : defaultPortOffsetTop;
  const portColumnStyle = (offsetTop: number): React.CSSProperties =>
    centerPortsInHeader
      ? { height: headerHeight, display: 'flex', alignItems: 'center' }
      : { paddingTop: offsetTop };
  const nodeDimmed =
    connecting && isNodeFullyIncompatible(nodeId, docType, inputs, outputs);

  const inputPortKey = inputs.map((p) => p.id).join('\0');
  const outputPortKey = outputs.map((p) => p.id).join('\0');

  // React Flow caches handle bounds — remeasure when port columns move (e.g. LTX T2V drops media ports).
  useLayoutEffect(() => {
    updateNodeInternals(nodeId);
    const frame = requestAnimationFrame(() => updateNodeInternals(nodeId));
    return () => cancelAnimationFrame(frame);
  }, [
    inputPortKey,
    outputPortKey,
    inputs.length,
    outputs.length,
    isMedia,
    width,
    fillAspectRatio,
    nodeId,
    updateNodeInternals,
  ]);

  return (
    <div
      className={`templit-node relative overflow-visible${nodeDimmed ? ' templit-node-dimmed' : ''}${isMedia ? ' templit-media-node pt-7' : ''}${mediaPromptPinned ? ' templit-media-node-prompt-pinned' : ''}`}
      style={{ width, maxWidth: width }}
    >
      {inputs.length > 0 && (
        <div
          className="templit-port-column absolute top-0"
          style={{
            right: '100%',
            marginRight: PORT_GAP,
            ...portColumnStyle(inputPortOffsetTop),
          }}
        >
          <InputPortGrid
            nodeId={nodeId}
            ports={inputs}
            nodeDimmed={nodeDimmed}
            rowLayout={inputPortRowLayout}
            portsUnrouted={portsUnrouted}
            hidePortLabels={portsMinimal}
          />
        </div>
      )}

      {isMedia && mediaTitle && (
        <div className="pointer-events-auto absolute left-0 top-0 z-20 flex max-w-full items-center gap-1.5">
          {mediaTitle}
        </div>
      )}

      <div
        className={`templit-card overflow-hidden rounded-2xl border border-line bg-card shadow-lg shadow-black/30 ${
          status ? `status-${status}` : ''
        }${isMedia ? ' templit-media-card' : ''}`}
        style={{ width: '100%' }}
      >
        {!isMedia && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-2.5${headerOnly ? '' : ' border-b border-line'}`}
          >
            <div className="min-w-0">
              {renameableTitleNodeId ? (
                <NodeDisplayNameEditor
                  nodeId={renameableTitleNodeId}
                  className="text-sm text-ink"
                  inputClassName="text-sm"
                />
              ) : (
                <p className="text-sm font-medium text-ink">{title}</p>
              )}
              {subtitle && <p className="text-[11px] text-ink-dim">{subtitle}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {headerExtra}
              {status && (
                <span
                  className={`max-w-[140px] truncate text-[10px] uppercase tracking-wide ${
                    status === 'failed'
                      ? 'text-red-400'
                      : status === 'succeeded'
                        ? 'text-emerald-400'
                        : status === 'running'
                          ? 'text-blue-400'
                          : 'text-ink-dim'
                  }`}
                  title={progress?.message}
                >
                  {status === 'running' && progress?.message ? progress.message : status}
                </span>
              )}
            </div>
          </div>
        )}

        {isMedia ? (
          <div
            className="templit-media-body group/media relative w-full overflow-hidden bg-[#111114]"
            style={{ aspectRatio: fillAspectRatio }}
          >
            {children}
            <div className="templit-media-scrim pointer-events-none absolute inset-x-0 bottom-0" aria-hidden />
            {overlay && (
              <div className="templit-media-overlay pointer-events-none absolute inset-0 z-20">{overlay}</div>
            )}
            <div className="templit-media-footer absolute inset-x-0 bottom-0 z-30">
              {mediaPrompt && (
                <div className="templit-media-prompt">
                  <div className="templit-media-prompt-inner">{mediaPrompt}</div>
                </div>
              )}
              {bottomBar && (
                <div className="templit-media-toolbar">
                  <div className="templit-media-toolbar-inner">{bottomBar}</div>
                </div>
              )}
            </div>
            {status === 'pending' && (
              <div className="pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-black/55 px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-dim backdrop-blur-sm">
                {progress?.message ?? 'Queued…'}
              </div>
            )}
            {status === 'running' && !locked && (
              <div className="pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-black/55 px-2 py-0.5 text-[10px] uppercase tracking-wide text-blue-300 backdrop-blur-sm">
                {progress?.message ?? 'Generating…'}
              </div>
            )}
            {locked && status === 'running' && (
              <>
                <div
                  className="pointer-events-auto absolute inset-0 z-[35] cursor-wait bg-black/20"
                  title="Generating — settings locked until complete"
                  aria-hidden
                />
                <div className="pointer-events-none absolute left-3 top-3 z-[40] rounded-full bg-black/60 px-2 py-0.5 text-[10px] uppercase tracking-wide text-blue-300 backdrop-blur-sm">
                  {progress?.message ?? 'Generating…'}
                </div>
              </>
            )}
            {locked && status === 'pending' && (
              <>
                <div
                  className="pointer-events-auto absolute inset-0 z-[35] cursor-wait bg-black/10"
                  title="Queued — waiting for worker"
                  aria-hidden
                />
                <div className="pointer-events-none absolute left-3 top-3 z-[40] rounded-full bg-black/60 px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-dim backdrop-blur-sm">
                  {progress?.message ?? 'Queued…'}
                </div>
              </>
            )}
          </div>
        ) : (
          children && <div className={`min-w-0 overflow-hidden ${bodyClassName}`}>{children}</div>
        )}
        {error && <p className="break-words px-3 pb-2 text-[11px] text-red-400">{error}</p>}
        {!isMedia && footer && <div className="border-t border-line px-3 py-2">{footer}</div>}
      </div>

      {outputs.length > 0 && (
        <div
          className="templit-port-column absolute top-0"
          style={{
            left: '100%',
            marginLeft: PORT_GAP,
            ...portColumnStyle(outputPortOffsetTop),
          }}
        >
          <OutputPortGrid
            nodeId={nodeId}
            ports={outputs}
            nodeDimmed={nodeDimmed}
            rowLayout={outputPortRowLayout}
            portsUnrouted={portsUnrouted}
            hidePortLabels={portsMinimal}
          />
        </div>
      )}
    </div>
  );
}

export function MediaRunButton({ nodeId }: { nodeId: string }) {
  const { runNodes, isNodeLocked } = useCanvasApi();
  const disabled = isNodeLocked(nodeId);
  return (
    <button
      type="button"
      className="nodrag flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/40 bg-transparent text-white/90 backdrop-blur-[2px] transition hover:border-white/60 hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40"
      disabled={disabled}
      onClick={() => runNodes([nodeId])}
      aria-label="Run node"
    >
      <svg viewBox="0 0 16 16" className="ml-0.5 h-3 w-3 fill-current" aria-hidden>
        <path d="M4 2.5v11l9-5.5-9-5.5z" />
      </svg>
    </button>
  );
}

export function RunNodeButton({ nodeId }: { nodeId: string }) {
  const { runNodes, isNodeLocked } = useCanvasApi();
  const disabled = isNodeLocked(nodeId);
  return (
    <button
      className="btn ml-auto px-2.5 py-1 text-xs"
      disabled={disabled}
      onClick={() => runNodes([nodeId])}
    >
      → Run node
    </button>
  );
}
