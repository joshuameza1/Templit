'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  MiniMap,
  addEdge,
  reconnectEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  useStoreApi,
  useUpdateNodeInternals,
  PanOnScrollMode,
  SelectionMode,
  type Connection,
  type Edge,
  type HandleType,
  type Node,
  type IsValidConnection,
  type EdgeChange,
  type FinalConnectionState,
  type OnConnectStartParams,
  type NodeChange,
} from '@xyflow/react';
import { resolveLiveGraphOutputs, type NodeOutputs } from '@templit/engine';
import {
  isPersistableNodeOutput,
  sanitizeNodeOutput,
  appendGenerationToParams,
  buildNodeAssetParams,
  buildUploadMeta,
  clearGenerationsInParams,
  clearNodeAssetParams,
  deleteGenerationFromParams,
  getPortsForNode,
  NodeType,
  parsePortType,
  portTypesMatch,
  portTypesConnect,
  routerInputAccepts,
  routerOutputType,
  routerRoutedType,
  isImageReferencesPortForNode,
  isMultiWireInputPort,
  maxImageReferencesForModel,
  setGenerationIndexInParams,
  type GenerationJobMeta,
  type PortTypeId,
  WORKFLOW_HUB_DROP_PORT,
  type WorkflowDocument,
} from '@templit/schema';
import {
  docToFlow,
  docTypeOf,
  edgeStyleFor,
  flowToDoc,
  newNodeId,
  rfTypeOf,
  templitFlowNodeShell,
  toNodeInstance,
  type CanvasNode,
} from '@/lib/flow/convert';
import {
  BASE_NODE_CATALOG,
  filterCatalogForConnection,
  pickConnectPorts,
  resolvePortType,
  type ConnectFilter,
  type NodeCatalogItem,
} from '@/lib/flow/nodeCatalog';
import { nodePositionForHandleAt } from '@/lib/flow/nodeLayout';
import {
  canAddCompatibleInput,
  nextExpandableInputPort,
} from '@/lib/flow/expandableInputs';
import {
  getAddInputHighlight as computeAddInputHighlight,
  getPortConnectHighlight,
  isNodeFullyIncompatible as computeNodeFullyIncompatible,
  type ConnectionDragState,
} from '@/lib/flow/portHighlight';
import { patchHubConnection, syncWorkflowHubParams } from '@/lib/flow/workflowHubConnect';
import {
  connectPromptReferenceWire,
  disconnectPromptReferenceWire,
} from '@/lib/flow/promptReferenceWires';
import {
  buildClipboard,
  duplicateNodes,
  deselectAllEdges,
  getDuplicateSources,
  pasteClipboard,
  selectionAnchor,
  DUPLICATE_OFFSET,
  type ClipboardPayload,
} from '@/lib/flow/duplicate';
import {
  assignDisplayNamesToClones,
  paramsWithAllocatedDisplayName,
  pinMissingNodeDisplayNames,
} from '@/lib/flow/nodeDisplayName';
import { beginWireDetach, type WirePathEnd } from '@/lib/flow/wireDetach';
import { useCanvasHistory } from '@/lib/flow/canvasHistory';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  useCanvasViewportInput,
} from '@/lib/flow/viewportInput';
import {
  filterAllowedMediaFiles,
  probeMediaFile,
  uploadWorkspaceAsset,
} from '@/lib/assets/upload';
import type { StatusKind } from '@/components/StatusToast';
import { CanvasContext, type NodeRunState } from './context';
import { isNodeRunLocked } from './context';
import TemplitEdge from './edges/TemplitEdge';
import NodeSearchMenu from './NodeSearchMenu';
import TextNode from './nodes/TextNode';
import AssistantNode from './nodes/AssistantNode';
import ImageGeneratorNode from './nodes/ImageGeneratorNode';
import VideoGeneratorNode from './nodes/VideoGeneratorNode';
import MediaAssetNode from './nodes/MediaAssetNode';
import { WorkflowInputNode, WorkflowOutputNode } from './nodes/WorkflowIONode';
import { WorkflowInputsHubNode, WorkflowOutputsHubNode } from './nodes/WorkflowHubNodes';
import SubworkflowNode from './nodes/SubworkflowNode';
import RouterNode from './nodes/RouterNode';
import {
  CombineTextNode,
  SplitTextNode,
  MakeArrayNode,
  SplitArrayNode,
} from './nodes/TextUtilityNodes';

const PROXIMITY_RADIUS = 220;

interface AltDragState {
  idMap: Map<string, string>;
  startPositions: Map<string, { x: number; y: number }>;
  anchorId: string;
  cloneIds: Set<string>;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.closest('.nodrag'));
}

const nodeTypes = {
  templitText: TextNode,
  templitAssistant: AssistantNode,
  templitImageGenerator: ImageGeneratorNode,
  templitVideoGenerator: VideoGeneratorNode,
  templitMediaImage: MediaAssetNode,
  templitMediaVideo: MediaAssetNode,
  templitMediaAudio: MediaAssetNode,
  templitCombineText: CombineTextNode,
  templitSplitText: SplitTextNode,
  templitMakeArray: MakeArrayNode,
  templitSplitArray: SplitArrayNode,
  templitRouter: RouterNode,
  templitInput: WorkflowInputNode,
  templitOutput: WorkflowOutputNode,
  templitWorkflowInputs: WorkflowInputsHubNode,
  templitWorkflowOutputs: WorkflowOutputsHubNode,
  templitSubworkflow: SubworkflowNode,
};

const edgeTypes = {
  templit: TemplitEdge,
};

export interface FlowCanvasHandle {
  getDoc(): WorkflowDocument;
  getSelectedNodeIds(): string[];
  appendGeneration(
    nodeId: string,
    output: Record<string, unknown>,
    meta?: GenerationJobMeta,
  ): void;
  /** Sync any in-progress prompt editors into node params before run/save. */
  flushPromptEditors(): void;
  /** @deprecated Use right-click or drag-to-empty on the canvas instead. */
  addNode(docType: string, params?: Record<string, unknown>): void;
  focusNode(nodeId: string): void;
}

export interface FlowCanvasProps {
  initialDoc: WorkflowDocument;
  workspaceId: string | null;
  atlasDryRunEnabled?: boolean;
  statuses: Record<string, NodeRunState>;
  running: boolean;
  onRunNodes(nodeIds: string[]): void;
  onDocumentChange?: (doc: WorkflowDocument) => void;
  onNotify?: (message: string, kind?: StatusKind) => void;
  extraCatalogItems?: NodeCatalogItem[];
  onCatalogOpen?: () => void;
}

interface MenuState {
  screenX: number;
  screenY: number;
  flowX: number;
  flowY: number;
  connectFilter: ConnectFilter | null;
}

const FlowCanvasInner = forwardRef<FlowCanvasHandle, FlowCanvasProps>(function FlowCanvasInner(
  {
    initialDoc,
    workspaceId,
    atlasDryRunEnabled = false,
    statuses,
    running,
    onRunNodes,
    onDocumentChange,
    onNotify,
    extraCatalogItems = [],
    onCatalogOpen,
  },
  ref,
) {
  const initial = useMemo(() => {
    const flow = docToFlow(initialDoc);
    const syncedNodes = syncWorkflowHubParams(flow.nodes, flow.edges);
    return {
      nodes: pinMissingNodeDisplayNames(syncedNodes),
      edges: flow.edges,
    };
  }, [initialDoc]);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges);

  const routerStrokeKey = useMemo(
    () =>
      nodes
        .filter((n) => docTypeOf(n) === NodeType.Router)
        .map((n) => `${n.id}:${String(n.data.params.routedType ?? '')}`)
        .join('|'),
    [nodes],
  );

  useEffect(() => {
    setEdges((eds) => {
      let changed = false;
      const next = eds.map((e) => {
        const source = nodes.find((n) => n.id === e.source);
        if (!source || docTypeOf(source) !== NodeType.Router) return e;
        const style = edgeStyleFor(source, e.sourceHandle ?? '');
        if (e.style?.stroke === style.stroke) return e;
        changed = true;
        return { ...e, style };
      });
      return changed ? next : eds;
    });
  }, [routerStrokeKey, nodes, setEdges]);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [connectionDrag, setConnectionDrag] = useState<ConnectionDragState | null>(null);
  const [reconnectingEdgeId, setReconnectingEdgeId] = useState<string | null>(null);
  const [reconnectingHandle, setReconnectingHandle] = useState<HandleType | null>(null);
  const [highlightedReference, setHighlightedReferenceState] = useState<{
    sourceNodeId: string;
    consumerNodeId: string;
  } | null>(null);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const connectionDragRef = useRef<ConnectionDragState | null>(null);
  connectionDragRef.current = connectionDrag;
  const isReconnectingRef = useRef(false);
  const { screenToFlowPosition, setCenter, getNode } = useReactFlow();
  const storeApi = useStoreApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const flowRootRef = useRef<HTMLDivElement>(null);
  useCanvasViewportInput(flowRootRef, CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM);

  const clipboardRef = useRef<ClipboardPayload | null>(null);
  const pasteCountRef = useRef(0);
  const altDragRef = useRef<AltDragState | null>(null);
  const paramsHistoryArmedRef = useRef(false);
  const paramsHistoryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptFlushersRef = useRef(new Set<() => void>());
  const docChangeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleDocumentChange = useCallback(() => {
    if (!onDocumentChange) return;
    if (docChangeTimerRef.current) clearTimeout(docChangeTimerRef.current);
    docChangeTimerRef.current = setTimeout(() => {
      onDocumentChange(flowToDoc(nodesRef.current, edgesRef.current));
    }, 600);
  }, [onDocumentChange]);

  const registerPromptFlusher = useCallback((flush: () => void) => {
    promptFlushersRef.current.add(flush);
    return () => {
      promptFlushersRef.current.delete(flush);
    };
  }, []);

  const flushPromptEditors = useCallback(() => {
    for (const flush of promptFlushersRef.current) flush();
  }, []);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const statusesRef = useRef(statuses);
  statusesRef.current = statuses;

  const isNodeLocked = useCallback((nodeId: string) => {
    return isNodeRunLocked(statusesRef.current[nodeId]?.status);
  }, []);

  const focusNode = useCallback(
    (nodeId: string) => {
      const node = getNode(nodeId);
      if (!node) return;
      const width = node.measured?.width ?? node.width ?? 280;
      const height = node.measured?.height ?? node.height ?? 200;
      const zoom = storeApi.getState().transform[2];
      void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
        zoom,
        duration: 450,
      });
    },
    [getNode, setCenter, storeApi],
  );

  const setHighlightedReference = useCallback(
    (sourceNodeId: string | null, consumerNodeId?: string) => {
      if (!sourceNodeId || !consumerNodeId) {
        setHighlightedReferenceState(null);
        return;
      }
      setHighlightedReferenceState({ sourceNodeId, consumerNodeId });
    },
    [],
  );

  useEffect(() => {
    if (!onDocumentChange) return;
    const raw = docToFlow(initialDoc).nodes;
    const pinned = pinMissingNodeDisplayNames(raw);
    const migrated = pinned.some((node, index) => {
      const before = raw[index]?.data?.params?.displayName;
      const after = node.data.params.displayName;
      return before !== after;
    });
    if (migrated) scheduleDocumentChange();
  }, [initialDoc, onDocumentChange, scheduleDocumentChange]);

  const getSnapshot = useCallback(
    () => ({ nodes: nodesRef.current, edges: edgesRef.current }),
    [],
  );

  const applySnapshot = useCallback(
    (snapshot: { nodes: CanvasNode[]; edges: Edge[] }) => {
      altDragRef.current = null;
      setConnectionDrag(null);
      isReconnectingRef.current = false;
      setReconnectingEdgeId(null);
      setReconnectingHandle(null);
      setMenu(null);
      setNodes(snapshot.nodes);
      setEdges(snapshot.edges);
    },
    [setNodes, setEdges],
  );

  const { pushHistory, pushHistoryOnce, undo, redo } = useCanvasHistory(getSnapshot, applySnapshot);

  const catalog = useMemo(
    () => [...BASE_NODE_CATALOG, ...extraCatalogItems],
    [extraCatalogItems],
  );

  const menuItems = useMemo(() => {
    if (!menu) return [];
    let items = catalog;
    if (menu.connectFilter) {
      items = filterCatalogForConnection(items, menu.connectFilter);
    }
    return items;
  }, [catalog, menu]);

  const connectPortType = menu?.connectFilter?.portType ?? null;

  const resolvePorts = useCallback((node: CanvasNode) => getPortsForNode(toNodeInstance(node)), []);

  const connectTargetFor = useCallback((instance: ReturnType<typeof toNodeInstance>, portId: string) => ({
    nodeType: instance.type,
    portId,
    imageInputCount: Math.max(0, Number(instance.params.imageInputs) || 0),
    params: instance.params,
  }), []);

  const targetPortIsMultiWire = useCallback(
    (targetNode: CanvasNode, targetHandle: string | null | undefined): boolean => {
      if (!targetHandle) return false;
      const instance = toNodeInstance(targetNode);
      const port = resolvePorts(targetNode).inputs.find((p) => p.id === targetHandle);
      if (!port) return false;
      return isMultiWireInputPort(instance.type, targetHandle, instance.params, port.type);
    },
    [resolvePorts],
  );

  const checkConnection = useCallback(
    (conn: Connection | Edge): boolean => {
      if (!conn.source || !conn.target || conn.source === conn.target) return false;
      if (isNodeLocked(conn.source) || isNodeLocked(conn.target)) return false;
      const source = nodesRef.current.find((n) => n.id === conn.source);
      const target = nodesRef.current.find((n) => n.id === conn.target);
      if (!source || !target) return false;

      const sourceInstance = toNodeInstance(source);
      const targetInstance = toNodeInstance(target);
      const sourceHandle = conn.sourceHandle ?? '';
      const targetHandle = conn.targetHandle ?? '';
      const sourcePort = resolvePorts(source).outputs.find((p) => p.id === sourceHandle);
      const targetPort = resolvePorts(target).inputs.find((p) => p.id === targetHandle);

      if (targetInstance.type === NodeType.WorkflowInputs) {
        const graphInput = resolvePorts(source).inputs.find((p) => p.id === sourceHandle);
        return Boolean(graphInput);
      }
      if (targetInstance.type === NodeType.WorkflowOutputs) {
        const graphOutput = resolvePorts(source).outputs.find((p) => p.id === sourceHandle);
        if (!graphOutput) return false;
        if (!targetHandle || targetHandle === WORKFLOW_HUB_DROP_PORT) return true;
        const hubInput = resolvePorts(target).inputs.find((p) => p.id === targetHandle);
        return Boolean(
          hubInput &&
            portTypesConnect(graphOutput.type, hubInput.type, connectTargetFor(targetInstance, targetHandle)),
        );
      }

      if (sourceInstance.type === NodeType.WorkflowInputs) {
        const graphInput = resolvePorts(target).inputs.find((p) => p.id === targetHandle);
        if (!graphInput) return false;
        if (!sourceHandle || sourceHandle === WORKFLOW_HUB_DROP_PORT) return true;
        const hubOutput = resolvePorts(source).outputs.find((p) => p.id === sourceHandle);
        return Boolean(
          hubOutput &&
            portTypesConnect(hubOutput.type, graphInput.type, connectTargetFor(targetInstance, targetHandle)),
        );
      }

      if (sourceInstance.type === NodeType.Router && sourceHandle === 'value') {
        const graphInput = resolvePorts(target).inputs.find((p) => p.id === targetHandle);
        if (!graphInput) return false;
        const routed = routerOutputType(sourceInstance);
        if (!routed) return true;
        return portTypesConnect(routed, graphInput.type, connectTargetFor(targetInstance, targetHandle));
      }

      if (!sourcePort || !targetPort) return false;

      if (sourceInstance.type === NodeType.WorkflowOutputs) return false;

      if (
        targetInstance.type === NodeType.Router &&
        conn.targetHandle === 'value' &&
        routerInputAccepts(targetInstance, sourcePort.type)
      ) {
        return true;
      }

      return portTypesConnect(
        sourcePort.type,
        targetPort.type,
        connectTargetFor(targetInstance, targetHandle),
      );
    },
    [resolvePorts, connectTargetFor, isNodeLocked],
  );

  const setRouterRoutedType = useCallback(
    (routerNodeId: string, portType: PortTypeId | '') => {
      setNodes((ns) =>
        ns.map((n) =>
          n.id === routerNodeId
            ? { ...n, data: { ...n.data, params: { ...n.data.params, routedType: portType } } }
            : n,
        ),
      );
    },
    [setNodes],
  );

  const connect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;

      pushHistory();

      const hubPatch = patchHubConnection(nodesRef.current, conn, edgesRef.current);
      const resolvedConn = hubPatch.conn;

      if (hubPatch.nodes !== nodesRef.current) {
        setNodes(hubPatch.nodes);
        nodesRef.current = hubPatch.nodes;
      }

      const sourceNode = nodesRef.current.find((n) => n.id === resolvedConn.source);
      const target = nodesRef.current.find((n) => n.id === resolvedConn.target);
      if (!sourceNode) return;

      let styleSourceNode = sourceNode;
      const sourcePort = resolvePorts(sourceNode).outputs.find(
        (p) => p.id === resolvedConn.sourceHandle,
      );
      const sourceInstance = toNodeInstance(sourceNode);
      if (
        sourceInstance.type === NodeType.Router &&
        resolvedConn.sourceHandle === 'value' &&
        !routerRoutedType(sourceInstance) &&
        target
      ) {
        const graphInput = resolvePorts(target).inputs.find(
          (p) => p.id === resolvedConn.targetHandle,
        );
        if (graphInput) {
          setRouterRoutedType(sourceNode.id, graphInput.type);
          styleSourceNode = {
            ...sourceNode,
            data: {
              ...sourceNode.data,
              params: { ...sourceNode.data.params, routedType: graphInput.type },
            },
          };
        }
      }
      if (
        target &&
        docTypeOf(target) === NodeType.Router &&
        conn.targetHandle === 'value' &&
        sourcePort
      ) {
        setRouterRoutedType(target.id, sourcePort.type);
      }

      const multiConnect = target && targetPortIsMultiWire(target, resolvedConn.targetHandle);
      const hubInputMulti =
        docTypeOf(sourceNode) === NodeType.WorkflowInputs &&
        Boolean(resolvedConn.sourceHandle) &&
        resolvedConn.sourceHandle !== WORKFLOW_HUB_DROP_PORT;

      setEdges((eds) => {
        if (hubInputMulti) {
          const duplicate = eds.some(
            (e) =>
              e.source === resolvedConn.source &&
              e.sourceHandle === resolvedConn.sourceHandle &&
              e.target === resolvedConn.target &&
              e.targetHandle === resolvedConn.targetHandle,
          );
          if (duplicate) return eds;
        }

        if (multiConnect && target && !hubInputMulti) {
          const duplicate = eds.some(
            (e) =>
              e.target === resolvedConn.target &&
              e.targetHandle === resolvedConn.targetHandle &&
              e.source === resolvedConn.source,
          );
          if (duplicate) return eds;
          const wired = eds.filter(
            (e) => e.target === resolvedConn.target && e.targetHandle === resolvedConn.targetHandle,
          ).length;
          const model =
            typeof target.data.params.model === 'string' ? target.data.params.model : '';
          const limit =
            docTypeOf(target) === NodeType.VideoGenerator
              ? conn.targetHandle?.startsWith('video_')
                ? 3
                : conn.targetHandle?.startsWith('audio_')
                  ? 3
                  : 9
              : model
                ? maxImageReferencesForModel(model)
                : 14;
          if (wired >= limit) return eds;
        }

        const allowMultipleTargetWires = multiConnect || hubInputMulti;
        const base = allowMultipleTargetWires
          ? eds
          : eds.filter(
              (e) =>
                !(
                  e.target === resolvedConn.target && e.targetHandle === resolvedConn.targetHandle
                ),
            );

        const next = addEdge(
          {
            ...resolvedConn,
            id: newNodeId('edge'),
            style: edgeStyleFor(styleSourceNode, resolvedConn.sourceHandle ?? ''),
          },
          base,
        );
        setNodes((ns) => syncWorkflowHubParams(ns, next));
        return next;
      });
      scheduleDocumentChange();
    },
    [resolvePorts, setEdges, setNodes, setRouterRoutedType, pushHistory, scheduleDocumentChange, targetPortIsMultiWire],
  );

  const isValidConnection: IsValidConnection<Edge> = useCallback(
    (conn) => checkConnection(conn),
    [checkConnection],
  );

  const onConnect = useCallback(
    (conn: Connection) => {
      if (checkConnection(conn)) connect(conn);
      setConnectionDrag(null);
    },
    [checkConnection, connect],
  );

  const onConnectStart = useCallback(
    (_event: MouseEvent | TouchEvent, params: OnConnectStartParams) => {
      const { nodeId, handleId, handleType } = params;
      if (!nodeId || !handleId || !handleType) return;

      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (!node) return;

      const portType = resolvePortType(toNodeInstance(node), handleType, handleId);
      if (!portType) return;

      setConnectionDrag({ nodeId, handleId, handleKind: handleType, portType });
    },
    [],
  );

  const openMenu = useCallback(
    (screenX: number, screenY: number, connectFilter: ConnectFilter | null) => {
      onCatalogOpen?.();
      const flow = screenToFlowPosition({ x: screenX, y: screenY });
      setMenu({
        screenX,
        screenY,
        flowX: flow.x,
        flowY: flow.y,
        connectFilter,
      });
    },
    [onCatalogOpen, screenToFlowPosition],
  );

  const connectViaAddInput = useCallback(
    (targetNodeId: string, targetDocType: string, drag: ConnectionDragState): boolean => {
      if (drag.nodeId === targetNodeId) return false;

      pushHistory();

      const sourceNode = nodesRef.current.find((n) => n.id === drag.nodeId);
      const targetNode = nodesRef.current.find((n) => n.id === targetNodeId);
      if (!sourceNode || !targetNode) return false;

      const targetInstance = toNodeInstance(targetNode);
      if (!canAddCompatibleInput(targetDocType, drag.portType, drag.handleKind, targetInstance.params)) {
        return false;
      }

      const sourcePort = resolvePorts(sourceNode).outputs.find((p) => p.id === drag.handleId);
      if (!sourcePort) return false;
      if (
        targetDocType === NodeType.ImageGenerator ||
        targetDocType === NodeType.Assistant
      ) {
        if (parsePortType(sourcePort.type).base !== 'image') return false;
      } else if (targetDocType === NodeType.VideoGenerator) {
        const dragBase = parsePortType(sourcePort.type).base;
        if (dragBase !== 'image' && dragBase !== 'video' && dragBase !== 'audio') {
          return false;
        }
      } else if (!portTypesMatch(sourcePort.type, 'string')) {
        return false;
      }

      const next = nextExpandableInputPort(targetDocType, targetInstance.params, drag.portType);
      if (!next) return false;

      setNodes((ns) =>
        ns.map((n) =>
          n.id === targetNodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  params: { ...n.data.params, ...next.paramsPatch },
                },
              }
            : n,
        ),
      );
      const updatedParams = { ...targetInstance.params, ...next.paramsPatch };
      const updatedInstance = { ...targetInstance, params: updatedParams };
      const targetPort = getPortsForNode(updatedInstance).inputs.find((p) => p.id === next.portId);
      const multiConnect =
        targetPort &&
        isMultiWireInputPort(targetDocType, next.portId, updatedParams, targetPort.type);
      setEdges((eds) => {
        if (multiConnect) {
          const duplicate = eds.some(
            (e) =>
              e.target === targetNodeId &&
              e.targetHandle === next.portId &&
              e.source === drag.nodeId,
          );
          if (duplicate) return eds;
          const wired = eds.filter(
            (e) => e.target === targetNodeId && e.targetHandle === next.portId,
          ).length;
          const model =
            typeof targetNode.data.params.model === 'string'
              ? targetNode.data.params.model
              : '';
          const limit =
            targetDocType === NodeType.VideoGenerator
              ? next.portId.startsWith('video_')
                ? 3
                : next.portId.startsWith('audio_')
                  ? 3
                  : 9
              : model
                ? maxImageReferencesForModel(model)
                : 14;
          if (wired >= limit) return eds;
        }

        const base = multiConnect
          ? eds
          : eds.filter((e) => !(e.target === targetNodeId && e.targetHandle === next.portId));

        return addEdge(
          {
            source: drag.nodeId,
            sourceHandle: drag.handleId,
            target: targetNodeId,
            targetHandle: next.portId,
            id: newNodeId('edge'),
            style: edgeStyleFor(sourceNode, drag.handleId),
          },
          base,
        );
      });
      requestAnimationFrame(() => updateNodeInternals(targetNodeId));
      return true;
    },
    [resolvePorts, setNodes, setEdges, updateNodeInternals, pushHistory],
  );

  const clearRouterIfIdle = useCallback(
    (routerId: string, nextEdges: Edge[]) => {
      const hasInput = nextEdges.some((e) => e.target === routerId && e.targetHandle === 'value');
      const hasOutput = nextEdges.some((e) => e.source === routerId && e.sourceHandle === 'value');
      if (hasInput || hasOutput) return;
      setNodes((ns) =>
        ns.map((n) =>
          n.id === routerId
            ? { ...n, data: { ...n.data, params: { ...n.data.params, routedType: '' } } }
            : n,
        ),
      );
    },
    [setNodes],
  );

  const applyRouterTargetConnect = useCallback(
    (targetId: string, targetHandle: string | null | undefined, sourcePortType: PortTypeId) => {
      const target = nodesRef.current.find((n) => n.id === targetId);
      if (target && docTypeOf(target) === NodeType.Router && targetHandle === 'value') {
        setRouterRoutedType(targetId, sourcePortType);
      }
    },
    [setRouterRoutedType],
  );

  const tryConnectViaHubDrop = useCallback(
    (event: MouseEvent | TouchEvent, drag: ConnectionDragState): boolean => {
      const clientX = 'clientX' in event ? event.clientX : event.changedTouches[0]?.clientX ?? 0;
      const clientY = 'clientY' in event ? event.clientY : event.changedTouches[0]?.clientY ?? 0;
      const hit = document.elementFromPoint(clientX, clientY);
      const hubRoot = hit?.closest('[data-templit-workflow-hub]');
      if (!(hubRoot instanceof HTMLElement)) return false;

      const hubNodeId = hubRoot.getAttribute('data-node-id');
      if (!hubNodeId) return false;

      const hub = nodesRef.current.find((n) => n.id === hubNodeId);
      if (!hub) return false;

      const hubType = docTypeOf(hub);
      const bindingEl = hit?.closest('[data-hub-binding]');
      const dragNode = nodesRef.current.find((n) => n.id === drag.nodeId);
      const dragFromImageRefs =
        drag.handleKind === 'target' &&
        dragNode &&
        isImageReferencesPortForNode(
          docTypeOf(dragNode),
          drag.handleId,
          Math.max(0, Number(dragNode.data.params.imageInputs) || 0),
        );
      const hubHandle =
        dragFromImageRefs || !(bindingEl instanceof HTMLElement)
          ? WORKFLOW_HUB_DROP_PORT
          : (bindingEl.getAttribute('data-hub-binding') ?? WORKFLOW_HUB_DROP_PORT);

      if (hubType === NodeType.WorkflowInputs && drag.handleKind === 'target') {
        const conn: Connection = {
          source: hubNodeId,
          sourceHandle: hubHandle,
          target: drag.nodeId,
          targetHandle: drag.handleId,
        };
        if (!checkConnection(conn)) return false;
        connect(conn);
        return true;
      }

      if (hubType === NodeType.WorkflowOutputs && drag.handleKind === 'source') {
        const conn: Connection = {
          source: drag.nodeId,
          sourceHandle: drag.handleId,
          target: hubNodeId,
          targetHandle: hubHandle,
        };
        if (!checkConnection(conn)) return false;
        connect(conn);
        return true;
      }

      return false;
    },
    [checkConnection, connect],
  );

  const tryConnectViaAddInputAtPoint = useCallback(
    (event: MouseEvent | TouchEvent, drag: ConnectionDragState): boolean => {
      const clientX = 'clientX' in event ? event.clientX : event.changedTouches[0]?.clientX ?? 0;
      const clientY = 'clientY' in event ? event.clientY : event.changedTouches[0]?.clientY ?? 0;
      const addInputEl = document.elementFromPoint(clientX, clientY)?.closest('[data-templit-add-input]');
      if (!(addInputEl instanceof HTMLElement)) return false;
      const targetNodeId = addInputEl.dataset.nodeId;
      const targetDocType = addInputEl.dataset.nodeType;
      if (!targetNodeId || !targetDocType) return false;
      return connectViaAddInput(targetNodeId, targetDocType, drag);
    },
    [connectViaAddInput],
  );

  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      const hubPatch = patchHubConnection(nodesRef.current, newConnection, edgesRef.current);
      const resolvedConn = hubPatch.conn;
      if (!checkConnection(resolvedConn)) return;

      pushHistory();

      if (hubPatch.nodes !== nodesRef.current) {
        setNodes(hubPatch.nodes);
        nodesRef.current = hubPatch.nodes;
      }

      const source = nodesRef.current.find((n) => n.id === resolvedConn.source);
      if (!source) return;
      const sourcePort = resolvePorts(source).outputs.find((p) => p.id === resolvedConn.sourceHandle);
      if (!sourcePort) return;

      if (oldEdge.target !== resolvedConn.target) {
        clearRouterIfIdle(
          oldEdge.target,
          edgesRef.current.filter((e) => e.id !== oldEdge.id),
        );
      }

      applyRouterTargetConnect(resolvedConn.target, resolvedConn.targetHandle, sourcePort.type);

      const targetNode = nodesRef.current.find((n) => n.id === resolvedConn.target);
      const keepSiblingTargetWires =
        (targetNode && targetPortIsMultiWire(targetNode, resolvedConn.targetHandle)) ||
        docTypeOf(source) === NodeType.WorkflowInputs;

      setEdges((eds) => {
        const filtered = keepSiblingTargetWires
          ? eds.filter((e) => e.id !== oldEdge.id)
          : eds.filter(
              (e) =>
                e.id === oldEdge.id ||
                !(
                  e.target === resolvedConn.target && e.targetHandle === resolvedConn.targetHandle
                ),
            );
        const next = reconnectEdge(oldEdge, resolvedConn, filtered).map((e) =>
          e.source === resolvedConn.source &&
          e.target === resolvedConn.target &&
          e.sourceHandle === resolvedConn.sourceHandle &&
          e.targetHandle === resolvedConn.targetHandle
            ? { ...e, style: edgeStyleFor(source, resolvedConn.sourceHandle ?? '') }
            : e,
        );
        setNodes((ns) => syncWorkflowHubParams(ns, next));
        return next;
      });
    },
    [
      checkConnection,
      resolvePorts,
      clearRouterIfIdle,
      applyRouterTargetConnect,
      setEdges,
      setNodes,
      pushHistory,
      targetPortIsMultiWire,
    ],
  );

  const onReconnectStart = useCallback(
    (_event: React.MouseEvent, edge: Edge, handleType: HandleType) => {
      isReconnectingRef.current = true;
      setReconnectingEdgeId(edge.id);
      setReconnectingHandle(handleType);
    },
    [],
  );

  const onReconnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, edge: Edge, _handleType: HandleType, connectionState: FinalConnectionState) => {
      isReconnectingRef.current = false;
      setReconnectingEdgeId(null);
      setReconnectingHandle(null);
      const drag = connectionDragRef.current;

      if (!connectionState.isValid) {
        if (drag?.handleKind === 'source' && tryConnectViaAddInputAtPoint(event, drag)) {
          pushHistory();
          const next = edgesRef.current.filter((e) => e.id !== edge.id);
          setEdges(next);
          clearRouterIfIdle(edge.target, next);
          clearRouterIfIdle(edge.source, next);
          setConnectionDrag(null);
          return;
        }

        pushHistory();
        const next = edgesRef.current.filter((e) => e.id !== edge.id);
        clearRouterIfIdle(edge.target, next);
        clearRouterIfIdle(edge.source, next);
        setEdges(next);
      }

      setConnectionDrag(null);
    },
    [tryConnectViaAddInputAtPoint, clearRouterIfIdle, setEdges, pushHistory],
  );

  const startWireDetach = useCallback(
    (edgeId: string, pathEnd: WirePathEnd, event: React.MouseEvent) => {
      const edge = edgesRef.current.find((e) => e.id === edgeId);
      if (!edge) return;
      beginWireDetach(storeApi, edge, pathEnd, event, {
        onReconnect,
        onReconnectStart,
        onReconnectEnd,
      });
    },
    [storeApi, onReconnect, onReconnectStart, onReconnectEnd],
  );

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const drag = connectionDragRef.current;

      if (isReconnectingRef.current) {
        return;
      }

      if (!state.isValid && drag) {
        if (tryConnectViaHubDrop(event, drag)) {
          setConnectionDrag(null);
          return;
        }
        if (drag.handleKind === 'source' && tryConnectViaAddInputAtPoint(event, drag)) {
          setConnectionDrag(null);
          return;
        }
      }

      setConnectionDrag(null);

      if (state.toNode) return;
      const fromNode = state.fromNode;
      const fromHandle = state.fromHandle;
      if (!fromNode || !fromHandle?.id || !fromHandle.type) return;

      const instance = toNodeInstance({
        id: fromNode.id,
        type: fromNode.type ?? '',
        position: fromNode.position,
        data: (fromNode.data as CanvasNode['data']) ?? { params: {} },
      });
      const portType = resolvePortType(instance, fromHandle.type, fromHandle.id);
      if (!portType) return;

      const clientX = 'clientX' in event ? event.clientX : event.changedTouches[0]?.clientX ?? 0;
      const clientY = 'clientY' in event ? event.clientY : event.changedTouches[0]?.clientY ?? 0;

      openMenu(clientX, clientY, {
        portType,
        handleKind: fromHandle.type,
        nodeId: fromNode.id,
        handleId: fromHandle.id,
      });
    },
    [tryConnectViaHubDrop, tryConnectViaAddInputAtPoint, openMenu],
  );

  const onPaneContextMenu = useCallback(
    (event: MouseEvent | React.MouseEvent) => {
      event.preventDefault();
      openMenu(event.clientX, event.clientY, null);
    },
    [openMenu],
  );

  const placeNode = useCallback(
    (item: NodeCatalogItem, dropPoint: { x: number; y: number }, connectFilter: ConnectFilter | null) => {
      pushHistory();

      const stubInstance = {
        id: '__placement__',
        type: item.type,
        position: { x: 0, y: 0 },
        params: { ...item.defaultParams },
      };

      let position = dropPoint;

      if (connectFilter) {
        const conn = pickConnectPorts(stubInstance, connectFilter, new Set());
        if (conn) {
          if (connectFilter.handleKind === 'source') {
            position = nodePositionForHandleAt(stubInstance, 'target', conn.targetHandle, dropPoint);
          } else {
            position = nodePositionForHandleAt(stubInstance, 'source', conn.sourceHandle, dropPoint);
          }
        }
      }

      const node: CanvasNode = {
        id: newNodeId(item.type),
        type: rfTypeOf(item.type),
        position,
        data: {
          params: paramsWithAllocatedDisplayName(
            {
              ...item.defaultParams,
              ...(item.type === NodeType.Router && connectFilter
                ? { routedType: connectFilter.portType }
                : {}),
            },
            item.type,
            nodesRef.current,
          ),
        },
        ...templitFlowNodeShell(),
      };

      setNodes((ns) => [...ns, node]);

      if (!connectFilter) {
        scheduleDocumentChange();
        return;
      }

      const occupied = new Set(
        edgesRef.current.map((e) => `${e.target}:${e.targetHandle}`),
      );
      const conn = pickConnectPorts(
        toNodeInstance(node),
        connectFilter,
        occupied,
      );
      if (!conn) return;

      const sourceNode =
        conn.source === node.id ? node : nodesRef.current.find((n) => n.id === conn.source);
      const targetNode =
        conn.target === node.id ? node : nodesRef.current.find((n) => n.id === conn.target);
      if (!sourceNode || !targetNode) return;

      const sourcePort = resolvePorts(sourceNode).outputs.find((p) => p.id === conn.sourceHandle);
      const targetPort = resolvePorts(targetNode).inputs.find((p) => p.id === conn.targetHandle);
      if (!sourcePort || !targetPort) return;

      const targetInstance = toNodeInstance(targetNode);
      const valid =
        (targetInstance.type === NodeType.Router &&
          conn.targetHandle === 'value' &&
          routerInputAccepts(targetInstance, sourcePort.type)) ||
        portTypesMatch(sourcePort.type, targetPort.type);
      if (!valid) return;

      if (targetInstance.type === NodeType.Router && conn.targetHandle === 'value') {
        setRouterRoutedType(targetNode.id, sourcePort.type);
      }

      setEdges((eds) =>
        addEdge(
          {
            ...conn,
            id: newNodeId('edge'),
            style: edgeStyleFor(sourceNode, conn.sourceHandle),
          },
          eds.filter(
            (e) => !(e.target === conn.target && e.targetHandle === conn.targetHandle),
          ),
        ),
      );
      scheduleDocumentChange();
    },
    [resolvePorts, setNodes, setEdges, setRouterRoutedType, pushHistory, scheduleDocumentChange],
  );

  const onCanvasDragOver = useCallback((event: React.DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setFileDropActive(true);
  }, []);

  const onCanvasDragLeave = useCallback((event: React.DragEvent) => {
    if (event.dataTransfer.types.includes('Files')) {
      setFileDropActive(false);
    }
  }, []);

  const onCanvasFileDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setFileDropActive(false);

      if (!workspaceId) {
        onNotify?.('Sign in to upload assets', 'error');
        return;
      }

      const files = filterAllowedMediaFiles(event.dataTransfer.files);
      if (files.length === 0) {
        onNotify?.('Only image, video, and audio files are supported (PNG, JPEG, WebP, GIF, MP4, WebM, MP3, WAV, OGG, M4A)', 'error');
        return;
      }

      const dropPoint = screenToFlowPosition({ x: event.clientX, y: event.clientY });

      void (async () => {
        const created: CanvasNode[] = [];
        let batch = [...nodesRef.current];
        let failed = 0;

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          setUploadingCount((n) => n + 1);
          try {
            const probed = await probeMediaFile(file);
            if (!probed) {
              failed += 1;
              continue;
            }

            const uploaded = await uploadWorkspaceAsset(workspaceId, file);
            const nodeType =
              uploaded.kind === 'video'
                ? NodeType.MediaVideo
                : uploaded.kind === 'audio'
                  ? NodeType.MediaAudio
                  : NodeType.MediaImage;
            const nodeId = newNodeId(nodeType);
            const meta = buildUploadMeta({
              nodeId,
              nodeType,
              fileName: uploaded.fileName,
              fileSize: uploaded.fileSize,
              mime: uploaded.mime,
              assetId: uploaded.assetId,
              width: probed.width,
              height: probed.height,
              duration: probed.duration,
            });
            const node: CanvasNode = {
              id: nodeId,
              type: rfTypeOf(nodeType),
              position: { x: dropPoint.x + i * 48, y: dropPoint.y + i * 48 },
              data: {
                params: {
                  ...paramsWithAllocatedDisplayName(clearNodeAssetParams(), nodeType, batch),
                  ...buildNodeAssetParams({
                    url: uploaded.url,
                    mime: uploaded.mime,
                    kind: uploaded.kind,
                    savedAt: new Date().toISOString(),
                    meta,
                  }),
                },
              },
              ...templitFlowNodeShell(),
            };
            created.push(node);
            batch = [...batch, node];
          } catch (err) {
            failed += 1;
            onNotify?.(
              err instanceof Error ? err.message : 'Upload failed',
              'error',
            );
          } finally {
            setUploadingCount((n) => n - 1);
          }
        }

        if (created.length === 0) return;

        pushHistory();
        setNodes((ns) => [...ns, ...created]);
        scheduleDocumentChange();
        onNotify?.(
          `${created.length} asset${created.length === 1 ? '' : 's'} uploaded`,
          'success',
        );
        if (failed > 0) {
          onNotify?.(`${failed} file${failed === 1 ? '' : 's'} could not be uploaded`, 'error');
        }
      })();
    },
    [
      workspaceId,
      onNotify,
      screenToFlowPosition,
      pushHistory,
      setNodes,
      scheduleDocumentChange,
    ],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      const blocked = changes.some((change) => {
        if (change.type !== 'remove') return false;
        const edge = edgesRef.current.find((e) => e.id === change.id);
        if (!edge) return false;
        return isNodeLocked(edge.source) || isNodeLocked(edge.target);
      });
      if (blocked) return;

      if (changes.some((change) => change.type === 'remove')) {
        pushHistoryOnce();
      }

      const routerClears = new Set<string>();
      for (const change of changes) {
        if (change.type !== 'remove') continue;
        const edge = edgesRef.current.find((e) => e.id === change.id);
        if (!edge) continue;
        const target = nodesRef.current.find((n) => n.id === edge.target);
        const source = nodesRef.current.find((n) => n.id === edge.source);
        if (target && docTypeOf(target) === NodeType.Router) routerClears.add(edge.target);
        if (source && docTypeOf(source) === NodeType.Router) routerClears.add(edge.source);
      }

      const removedIds = changes
        .filter((change) => change.type === 'remove')
        .map((change) => change.id);
      const nextEdges =
        removedIds.length > 0
          ? edgesRef.current.filter((edge) => !removedIds.includes(edge.id))
          : edgesRef.current;

      onEdgesChange(changes);

      if (removedIds.length > 0) {
        setNodes((ns) => syncWorkflowHubParams(ns, nextEdges));
        for (const routerId of routerClears) {
          clearRouterIfIdle(routerId, nextEdges);
        }
      }

      if (changes.length > 0) scheduleDocumentChange();
    },
    [onEdgesChange, setNodes, pushHistoryOnce, scheduleDocumentChange, isNodeLocked, clearRouterIfIdle],
  );

  const onNodeDragStop = useCallback(
    (_event: unknown, dragged: Node) => {
      const node = nodesRef.current.find((n) => n.id === dragged.id);
      if (!node) return;
      const currentEdges = edgesRef.current;

      const occupiedInputs = new Set(currentEdges.map((e) => `${e.target}:${e.targetHandle}`));
      const hasAnyEdge = (id: string) =>
        currentEdges.some((e) => e.source === id || e.target === id);
      if (hasAnyEdge(node.id)) return;

      let best: { conn: Connection; distance: number } | null = null;

      for (const other of nodesRef.current) {
        if (other.id === node.id) continue;
        const dx = other.position.x - node.position.x;
        const dy = other.position.y - node.position.y;
        const distance = Math.hypot(dx, dy);
        if (distance > PROXIMITY_RADIUS) continue;

        const nodePorts = resolvePorts(node);
        const otherPorts = resolvePorts(other);

        const candidates: Connection[] = [];
        for (const out of nodePorts.outputs) {
          for (const inp of otherPorts.inputs) {
            candidates.push({ source: node.id, sourceHandle: out.id, target: other.id, targetHandle: inp.id });
          }
        }
        for (const out of otherPorts.outputs) {
          for (const inp of nodePorts.inputs) {
            candidates.push({ source: other.id, sourceHandle: out.id, target: node.id, targetHandle: inp.id });
          }
        }

        for (const conn of candidates) {
          if (occupiedInputs.has(`${conn.target}:${conn.targetHandle}`)) continue;
          if (!checkConnection(conn)) continue;
          if (!best || distance < best.distance) best = { conn, distance };
          break;
        }
      }

      if (best) connect(best.conn);
    },
    [checkConnection, connect, resolvePorts],
  );

  const updateParams = useCallback(
    (nodeId: string, patch: Record<string, unknown>, options?: { recordHistory?: boolean }) => {
      if (isNodeLocked(nodeId)) return;
      const recordHistory = options?.recordHistory ?? true;
      if (recordHistory && !paramsHistoryArmedRef.current) {
        pushHistory();
        paramsHistoryArmedRef.current = true;
      }

      setNodes((ns) => {
        const next = ns.map((n) =>
          n.id === nodeId
            ? { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } }
            : n,
        );
        nodesRef.current = next;
        return next;
      });

      if (recordHistory) {
        if (paramsHistoryTimerRef.current) clearTimeout(paramsHistoryTimerRef.current);
        paramsHistoryTimerRef.current = setTimeout(() => {
          paramsHistoryArmedRef.current = false;
        }, 400);
      }

      scheduleDocumentChange();
    },
    [setNodes, pushHistory, scheduleDocumentChange, isNodeLocked],
  );

  const appendGeneration = useCallback(
    (nodeId: string, output: Record<string, unknown>, meta?: GenerationJobMeta) => {
      if (!isPersistableNodeOutput(output)) return;
      setNodes((ns) =>
        ns.map((n) => {
          if (n.id !== nodeId) return n;
          const patch = appendGenerationToParams(n.data.params, output, meta);
          return { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } };
        }),
      );
      scheduleDocumentChange();
    },
    [setNodes, scheduleDocumentChange],
  );

  const setGenerationIndex = useCallback(
    (nodeId: string, index: number) => {
      if (isNodeLocked(nodeId)) return;
      setNodes((ns) =>
        ns.map((n) => {
          if (n.id !== nodeId) return n;
          const patch = setGenerationIndexInParams(n.data.params, index);
          return { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } };
        }),
      );
      scheduleDocumentChange();
    },
    [setNodes, scheduleDocumentChange, isNodeLocked],
  );

  const deleteGeneration = useCallback(
    (nodeId: string, generationId: string) => {
      if (isNodeLocked(nodeId)) return;
      setNodes((ns) =>
        ns.map((n) => {
          if (n.id !== nodeId) return n;
          const patch = deleteGenerationFromParams(n.data.params, generationId);
          return { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } };
        }),
      );
      scheduleDocumentChange();
    },
    [setNodes, scheduleDocumentChange, isNodeLocked],
  );

  const clearGenerations = useCallback(
    (nodeId: string, mode: 'all' | 'exceptCurrent') => {
      if (isNodeLocked(nodeId)) return;
      setNodes((ns) =>
        ns.map((n) => {
          if (n.id !== nodeId) return n;
          const patch = clearGenerationsInParams(n.data.params, mode);
          return { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } };
        }),
      );
      scheduleDocumentChange();
    },
    [setNodes, scheduleDocumentChange, isNodeLocked],
  );

  const mergeDuplicate = useCallback(
    (sources: CanvasNode[], offset: { x: number; y: number }) => {
      if (sources.some((n) => isNodeLocked(n.id))) return;
      const { nodes: dupNodes, edges: dupEdges } = duplicateNodes(
        sources,
        nodesRef.current,
        edgesRef.current,
        offset,
      );
      if (dupNodes.length === 0) return;

      pushHistory();

      const namedDupNodes = assignDisplayNamesToClones(dupNodes, nodesRef.current);
      const sourceIds = new Set(sources.map((n) => n.id));
      setNodes((ns) => [
        ...ns.map((n) => (sourceIds.has(n.id) ? { ...n, selected: false } : n)),
        ...namedDupNodes,
      ]);
      setEdges((eds) => [...deselectAllEdges(eds), ...dupEdges]);
    },
    [setNodes, setEdges, pushHistory, isNodeLocked],
  );

  const handleNodesChange = useCallback(
    (changes: NodeChange<CanvasNode>[]) => {
      const filteredChanges = changes.filter(
        (change) => change.type !== 'remove' || !isNodeLocked(change.id),
      );
      if (filteredChanges.length === 0) return;

      if (filteredChanges.some((change) => change.type === 'remove')) {
        pushHistoryOnce();
      }

      const alt = altDragRef.current;
      if (!alt) {
        onNodesChange(filteredChanges);
        const moved = filteredChanges.some(
          (change) =>
            change.type === 'position' &&
            'dragging' in change &&
            change.dragging === false,
        );
        const structural = filteredChanges.some(
          (change) => change.type === 'remove' || change.type === 'add' || change.type === 'dimensions',
        );
        if (moved || structural) scheduleDocumentChange();
        return;
      }

      // React Flow drags the original node — keep originals frozen; clones move in onNodeDrag.
      const altFiltered = filteredChanges.filter(
        (change) => change.type !== 'position' || !alt.startPositions.has(change.id),
      );
      if (altFiltered.length > 0) onNodesChange(altFiltered);
    },
    [onNodesChange, pushHistoryOnce, scheduleDocumentChange, isNodeLocked],
  );

  const beginAltDrag = useCallback(
    (node: Node) => {
      if (altDragRef.current) return;

      const canvasNode = nodesRef.current.find((n) => n.id === node.id);
      if (!canvasNode) return;

      const sources = getDuplicateSources(nodesRef.current, canvasNode);
      if (sources.length === 0) return;

      pushHistory();

      const startPositions = new Map(sources.map((n) => [n.id, { ...n.position }]));
      const { nodes: dupNodes, edges: dupEdges, idMap } = duplicateNodes(
        sources,
        nodesRef.current,
        edgesRef.current,
        { x: 0, y: 0 },
      );
      const namedDupNodes = assignDisplayNamesToClones(dupNodes, nodesRef.current);

      const sourceIds = new Set(sources.map((n) => n.id));
      const cloneIds = new Set(namedDupNodes.map((n) => n.id));

      altDragRef.current = {
        idMap,
        startPositions,
        anchorId: node.id,
        cloneIds,
      };

      setNodes((ns) => [
        ...ns.map((n) =>
          sourceIds.has(n.id) ? { ...n, selected: false, position: startPositions.get(n.id)! } : n,
        ),
        ...namedDupNodes.map((n) => ({ ...n, selected: true })),
      ]);
      setEdges((eds) => [...deselectAllEdges(eds), ...dupEdges]);
    },
    [setNodes, setEdges, pushHistory],
  );

  const onNodeDragStart = useCallback(
    (event: MouseEvent | TouchEvent, node: Node) => {
      if ('altKey' in event && event.altKey) {
        beginAltDrag(node);
        return;
      }
      pushHistoryOnce();
    },
    [beginAltDrag, pushHistoryOnce],
  );

  const onNodeDrag = useCallback(
    (_event: MouseEvent | TouchEvent, node: Node) => {
      const alt = altDragRef.current;
      if (!alt) return;

      const anchorStart = alt.startPositions.get(alt.anchorId);
      if (!anchorStart) return;

      const dx = node.position.x - anchorStart.x;
      const dy = node.position.y - anchorStart.y;

      setNodes((ns) =>
        ns.map((n) => {
          const frozen = alt.startPositions.get(n.id);
          if (frozen) return { ...n, position: frozen, selected: false };

          if (!alt.cloneIds.has(n.id)) return n;

          for (const [origId, cloneId] of alt.idMap) {
            if (n.id !== cloneId) continue;
            const origStart = alt.startPositions.get(origId);
            if (!origStart) return n;
            return {
              ...n,
              position: { x: origStart.x + dx, y: origStart.y + dy },
              selected: true,
            };
          }
          return n;
        }),
      );
    },
    [setNodes],
  );

  const handleNodeDragStop = useCallback(
    (event: MouseEvent | TouchEvent, node: Node) => {
      const alt = altDragRef.current;
      if (alt) {
        const anchorStart = alt.startPositions.get(alt.anchorId);
        const dx = anchorStart ? node.position.x - anchorStart.x : 0;
        const dy = anchorStart ? node.position.y - anchorStart.y : 0;

        setNodes((ns) =>
          ns.map((n) => {
            const frozen = alt.startPositions.get(n.id);
            if (frozen) return { ...n, position: frozen, selected: false };

            if (!alt.cloneIds.has(n.id)) return n;

            for (const [origId, cloneId] of alt.idMap) {
              if (n.id !== cloneId) continue;
              const origStart = alt.startPositions.get(origId);
              if (!origStart) return n;
              return {
                ...n,
                position: { x: origStart.x + dx, y: origStart.y + dy },
                selected: true,
              };
            }
            return n;
          }),
        );

        altDragRef.current = null;
        return;
      }
      onNodeDragStop(event, node);
      scheduleDocumentChange();
    },
    [onNodeDragStop, setNodes, scheduleDocumentChange],
  );

  useEffect(() => {
    return () => {
      if (paramsHistoryTimerRef.current) clearTimeout(paramsHistoryTimerRef.current);
      if (docChangeTimerRef.current) clearTimeout(docChangeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;

      const currentNodes = nodesRef.current;
      const selected = currentNodes.filter((n) => n.selected);

      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        const payload = buildClipboard(
          getDuplicateSources(currentNodes),
          edgesRef.current,
        );
        if (!payload) return;
        clipboardRef.current = payload;
        pasteCountRef.current = 0;
        return;
      }

      if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        const payload = clipboardRef.current;
        if (!payload) return;

        pushHistory();

        pasteCountRef.current += 1;
        const offset = {
          x: DUPLICATE_OFFSET.x * pasteCountRef.current,
          y: DUPLICATE_OFFSET.y * pasteCountRef.current,
        };
        const base =
          selected.length > 0
            ? selectionAnchor(selected)
            : screenToFlowPosition({
                x: window.innerWidth / 2,
                y: window.innerHeight / 2,
              });
        const { nodes: pastedNodes, edges: pastedEdges } = pasteClipboard(payload, {
          x: base.x + offset.x,
          y: base.y + offset.y,
        });
        const namedPastedNodes = assignDisplayNamesToClones(pastedNodes, nodesRef.current);

        setNodes((ns) => [
          ...ns.map((n) => ({ ...n, selected: false })),
          ...namedPastedNodes,
        ]);
        setEdges((eds) => [...deselectAllEdges(eds), ...pastedEdges]);
        return;
      }

      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        const sources = getDuplicateSources(currentNodes);
        if (sources.length === 0) return;
        mergeDuplicate(sources, DUPLICATE_OFFSET);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mergeDuplicate, screenToFlowPosition, setNodes, setEdges, pushHistory, undo, redo]);

  useImperativeHandle(
    ref,
    () => ({
      getDoc: () => flowToDoc(nodesRef.current, edgesRef.current),
      getSelectedNodeIds: () => nodesRef.current.filter((n) => n.selected).map((n) => n.id),
      flushPromptEditors,
      appendGeneration,
      addNode: (docType: string, params: Record<string, unknown> = {}) => {
        const position = screenToFlowPosition({
          x: window.innerWidth / 2 + (Math.random() - 0.5) * 120,
          y: window.innerHeight / 2 + (Math.random() - 0.5) * 120,
        });
        placeNode(
          {
            id: docType,
            type: docType,
            label: docType,
            category: 'core',
            defaultParams: params,
          },
          position,
          null,
        );
      },
      focusNode,
    }),
    [screenToFlowPosition, placeNode, appendGeneration, focusNode, flushPromptEditors],
  );

  const occupiedTargetKeys = useMemo(
    () => new Set(edges.map((e) => `${e.target}:${e.targetHandle}`)),
    [edges],
  );

  const getPortHighlight = useCallback(
    (nodeId: string, handleId: string, side: 'in' | 'out', portType: PortTypeId) => {
      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (connectionDrag && node) {
        const docType = docTypeOf(node);

        if (docType === NodeType.WorkflowInputs && side === 'out') {
          if (connectionDrag.nodeId === nodeId && connectionDrag.handleId === handleId) {
            return 'origin';
          }
          const peer = nodesRef.current.find((n) => n.id === connectionDrag.nodeId);
          if (!peer || connectionDrag.nodeId === nodeId) return 'incompatible';
          if (connectionDrag.handleKind === 'target') {
            const graphInput = resolvePorts(peer).inputs.find(
              (p) => p.id === connectionDrag.handleId,
            );
            if (graphInput) {
              if (handleId === WORKFLOW_HUB_DROP_PORT) return 'compatible';
              return portTypesConnect(portType, graphInput.type, connectTargetFor(toNodeInstance(peer), graphInput.id))
                ? 'compatible'
                : 'incompatible';
            }
          }
          if (connectionDrag.handleKind === 'source') {
            const graphInput = resolvePorts(peer).inputs.find(
              (p) => p.id === connectionDrag.handleId,
            );
            if (graphInput) return 'incompatible';
            const graphOutput = resolvePorts(peer).outputs.find(
              (p) => p.id === connectionDrag.handleId,
            );
            if (!graphOutput) return 'incompatible';
            if (handleId === WORKFLOW_HUB_DROP_PORT) return 'compatible';
            return portTypesConnect(graphOutput.type, portType) ? 'compatible' : 'incompatible';
          }
          return 'incompatible';
        }

        if (docType === NodeType.WorkflowOutputs && side === 'in') {
          if (connectionDrag.nodeId === nodeId && connectionDrag.handleId === handleId) {
            return 'origin';
          }
          const peer = nodesRef.current.find((n) => n.id === connectionDrag.nodeId);
          if (!peer || connectionDrag.nodeId === nodeId) return 'incompatible';
          if (connectionDrag.handleKind === 'source') {
            const graphOutput = resolvePorts(peer).outputs.find(
              (p) => p.id === connectionDrag.handleId,
            );
            if (!graphOutput) return 'incompatible';
            if (handleId === WORKFLOW_HUB_DROP_PORT) return 'compatible';
            return portTypesConnect(graphOutput.type, portType) ? 'compatible' : 'incompatible';
          }
          return 'incompatible';
        }

        if (docType === NodeType.Router && side === 'out' && handleId === 'value') {
          if (connectionDrag.nodeId === nodeId) return 'origin';
          if (connectionDrag.handleKind === 'target') {
            const instance = toNodeInstance(node);
            const routed = routerOutputType(instance);
            if (!routed) return 'compatible';
            return portTypesMatch(routed, connectionDrag.portType) ? 'compatible' : 'incompatible';
          }
        }

        if (docType === NodeType.Router) {
          const instance = toNodeInstance(node);
          const handleKind = side === 'in' ? 'target' : 'source';

          if (handleId === 'value' && handleKind === 'target' && connectionDrag.handleKind === 'source') {
            if (connectionDrag.nodeId === nodeId) return 'incompatible';
            return routerInputAccepts(instance, connectionDrag.portType) ? 'compatible' : 'incompatible';
          }

        if (handleId === 'value' && handleKind === 'source') {
          if (connectionDrag.nodeId === nodeId && connectionDrag.handleId === handleId) return 'origin';
          if (connectionDrag.handleKind === 'target') {
            const routed = routerOutputType(instance);
            if (!routed) return 'compatible';
            return portTypesMatch(routed, connectionDrag.portType) ? 'compatible' : 'incompatible';
          }
        }
        }
      }

      if (connectionDrag && node) {
        const handleKind = side === 'in' ? 'target' : 'source';
        if (connectionDrag.nodeId === nodeId && connectionDrag.handleId === handleId) {
          return 'origin';
        }
        if (connectionDrag.handleKind !== handleKind) {
          if (connectionDrag.handleKind === 'source' && side === 'in') {
            return portTypesConnect(
              connectionDrag.portType,
              portType,
              connectTargetFor(toNodeInstance(node), handleId),
            )
              ? 'compatible'
              : 'incompatible';
          }
          if (connectionDrag.handleKind === 'target' && side === 'out') {
            const peer = nodesRef.current.find((n) => n.id === connectionDrag.nodeId);
            if (peer) {
              return portTypesConnect(
                portType,
                connectionDrag.portType,
                connectTargetFor(toNodeInstance(peer), connectionDrag.handleId),
              )
                ? 'compatible'
                : 'incompatible';
            }
          }
        }
      }

      return getPortConnectHighlight(
        connectionDrag,
        nodeId,
        handleId,
        side === 'in' ? 'target' : 'source',
        portType,
      );
    },
    [connectionDrag, resolvePorts, connectTargetFor],
  );

  const isNodeFullyIncompatible = useCallback(
    (
      nodeId: string,
      nodeType: string | undefined,
      inputs: ReadonlyArray<{ id: string; type: PortTypeId }>,
      outputs: ReadonlyArray<{ id: string; type: PortTypeId }>,
    ) => {
      if (nodeType === NodeType.WorkflowInputs || nodeType === NodeType.WorkflowOutputs) {
        return false;
      }

      if (connectionDrag && nodeType === NodeType.Router && connectionDrag.nodeId !== nodeId) {
        const node = nodesRef.current.find((n) => n.id === nodeId);
        if (node) {
          const instance = toNodeInstance(node);
          if (
            connectionDrag.handleKind === 'source' &&
            routerInputAccepts(instance, connectionDrag.portType)
          ) {
            return false;
          }
          if (connectionDrag.handleKind === 'target') {
            const routed = routerOutputType(instance);
            if (!routed || portTypesMatch(routed, connectionDrag.portType)) return false;
          }
        }
      }

      if (connectionDrag?.handleKind === 'source') {
        const dragNode = nodesRef.current.find((n) => n.id === connectionDrag.nodeId);
        if (dragNode && docTypeOf(dragNode) === NodeType.Router) {
          const routed = routerOutputType(toNodeInstance(dragNode));
          if (!routed || inputs.some((p) => portTypesMatch(p.type, routed))) return false;
        }
      }

      return computeNodeFullyIncompatible(
        connectionDrag,
        nodeId,
        inputs,
        outputs,
        nodeType,
        nodesRef.current.find((n) => n.id === nodeId)?.data.params,
      );
    },
    [connectionDrag],
  );

  const getRouterIncomingType = useCallback(
    (nodeId: string): PortTypeId | null => {
      const edge = edgesRef.current.find((e) => e.target === nodeId && e.targetHandle === 'value');
      if (!edge) return null;
      const source = nodesRef.current.find((n) => n.id === edge.source);
      if (!source) return null;
      return resolvePorts(source).outputs.find((p) => p.id === edge.sourceHandle)?.type ?? null;
    },
    [resolvePorts],
  );

  const getAddInputHighlight = useCallback(
    (nodeId: string, nodeType: string) => {
      const params = nodesRef.current.find((n) => n.id === nodeId)?.data.params;
      return computeAddInputHighlight(connectionDrag, nodeId, nodeType, params);
    },
    [connectionDrag],
  );

  const liveOutputs = useMemo(() => {
    const doc = flowToDoc(nodes, edges);
    const runOutputs: Record<string, NodeOutputs> = {};
    for (const [nodeId, state] of Object.entries(statuses)) {
      if (!state.output || !isPersistableNodeOutput(state.output)) continue;
      runOutputs[nodeId] = sanitizeNodeOutput(state.output) as NodeOutputs;
    }
    return resolveLiveGraphOutputs(doc, { runOutputs });
  }, [nodes, edges, statuses]);

  const getLiveOutput = useCallback(
    (nodeId: string, portId: string) => {
      const live = liveOutputs[nodeId]?.[portId];
      if (live !== undefined) return live;
      return statuses[nodeId]?.output?.[portId];
    },
    [liveOutputs, statuses],
  );

  const getLiveInput = useCallback(
    (nodeId: string, portId: string) => {
      const doc = flowToDoc(nodesRef.current, edgesRef.current);
      const edges = doc.edges.filter((e) => e.target === nodeId && e.targetPort === portId);
      if (edges.length === 0) return undefined;
      const read = (source: string, sourcePort: string) => {
        const live = liveOutputs[source]?.[sourcePort];
        if (live !== undefined) return live;
        return statuses[source]?.output?.[sourcePort];
      };
      if (edges.length === 1) return read(edges[0].source, edges[0].sourcePort);
      return edges.map((e) => read(e.source, e.sourcePort));
    },
    [liveOutputs, statuses],
  );

  const pruneNodeOutputEdges = useCallback(
    (nodeId: string, maxItemIndex: number) => {
      setEdges((eds) =>
        eds.filter((e) => {
          if (e.source !== nodeId) return true;
          const match = /^item_(\d+)$/.exec(e.sourceHandle ?? '');
          if (!match) return true;
          return Number(match[1]) <= maxItemIndex;
        }),
      );
    },
    [setEdges],
  );

  const removeWorkflowHubBinding = useCallback(
    (hubNodeId: string, portId: string) => {
      if (isNodeLocked(hubNodeId)) return;
      const hub = nodesRef.current.find((n) => n.id === hubNodeId);
      if (!hub) return;
      pushHistory();
      const hubType = docTypeOf(hub);
      setEdges((eds) => {
        const next = eds.filter((e) => {
          if (hubType === NodeType.WorkflowInputs) {
            return !(e.source === hubNodeId && e.sourceHandle === portId);
          }
          if (hubType === NodeType.WorkflowOutputs) {
            return !(e.target === hubNodeId && e.targetHandle === portId);
          }
          return true;
        });
        setNodes((ns) => syncWorkflowHubParams(ns, next));
        return next;
      });
      scheduleDocumentChange();
    },
    [isNodeLocked, pushHistory, setEdges, setNodes, scheduleDocumentChange],
  );

  const connectPromptReference = useCallback(
    (consumerNodeId: string, sourceNodeId: string) => {
      if (isNodeLocked(consumerNodeId)) return;
      const result = connectPromptReferenceWire(
        nodesRef.current,
        edgesRef.current,
        consumerNodeId,
        sourceNodeId,
      );
      if (!result.connected) return;
      pushHistory();
      setNodes(result.nodes);
      setEdges(result.edges);
      requestAnimationFrame(() => updateNodeInternals(consumerNodeId));
      scheduleDocumentChange();
    },
    [isNodeLocked, pushHistory, setNodes, setEdges, updateNodeInternals, scheduleDocumentChange],
  );

  const disconnectPromptReference = useCallback(
    (consumerNodeId: string, sourceNodeId: string) => {
      if (isNodeLocked(consumerNodeId)) return;
      const nextEdges = disconnectPromptReferenceWire(
        edgesRef.current,
        consumerNodeId,
        sourceNodeId,
      );
      if (nextEdges.length === edgesRef.current.length) return;
      pushHistory();
      setEdges(nextEdges);
      scheduleDocumentChange();
    },
    [isNodeLocked, pushHistory, setEdges, scheduleDocumentChange],
  );

  const liveGraphRevision = useMemo(
    () =>
      nodes
        .map((n) => `${n.id}:${JSON.stringify(n.data.params)}`)
        .join('|') + `|${edges.map((e) => e.id).join(',')}`,
    [nodes, edges],
  );

  const api = useMemo(
    () => ({
      workspaceId,
      atlasDryRunEnabled,
      notify: onNotify,
      statuses,
      isNodeLocked,
      updateParams,
      appendGeneration,
      setGenerationIndex,
      deleteGeneration,
      clearGenerations,
      runNodes: onRunNodes,
      running,
      focusNode,
      setHighlightedReference,
      connecting: connectionDrag !== null,
      isNodeFullyIncompatible,
      getAddInputHighlight,
      getPortHighlight,
      getLiveOutput,
      getLiveInput,
      liveGraphRevision,
      getRouterIncomingType,
      pruneNodeOutputEdges,
      removeWorkflowHubBinding,
      connectPromptReference,
      disconnectPromptReference,
      registerPromptFlusher,
      startWireDetach,
      reconnectingEdgeId,
      reconnectingHandle,
    }),
    [
      workspaceId,
      atlasDryRunEnabled,
      onNotify,
      statuses,
      isNodeLocked,
      updateParams,
      appendGeneration,
      setGenerationIndex,
      deleteGeneration,
      clearGenerations,
      onRunNodes,
      running,
      focusNode,
      setHighlightedReference,
      connectionDrag,
      isNodeFullyIncompatible,
      getAddInputHighlight,
      getPortHighlight,
      getLiveOutput,
      getLiveInput,
      liveGraphRevision,
      getRouterIncomingType,
      pruneNodeOutputEdges,
      removeWorkflowHubBinding,
      connectPromptReference,
      disconnectPromptReference,
      registerPromptFlusher,
      startWireDetach,
      reconnectingEdgeId,
      reconnectingHandle,
    ],
  );

  const flowNodes = useMemo(
    () =>
      nodes.map((node) => {
        const locked = isNodeRunLocked(statuses[node.id]?.status);
        const refHighlighted = highlightedReference?.sourceNodeId === node.id;
        const hubType = docTypeOf(node);
        return {
          ...node,
          draggable: !locked,
          connectable: !locked,
          deletable: !locked,
          className:
            [
              node.className,
              refHighlighted ? 'templit-node-ref-highlight' : '',
              hubType === NodeType.WorkflowInputs || hubType === NodeType.WorkflowOutputs
                ? 'templit-workflow-hub-node'
                : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined,
        };
      }),
    [nodes, statuses, highlightedReference],
  );

  const flowEdges = useMemo(
    () =>
      edges.map((edge) => {
        const refHighlighted =
          highlightedReference &&
          edge.source === highlightedReference.sourceNodeId &&
          edge.target === highlightedReference.consumerNodeId;
        return {
          ...edge,
          className: [edge.className, refHighlighted ? 'templit-edge-ref-highlight' : '']
            .filter(Boolean)
            .join(' ') || undefined,
        };
      }),
    [edges, highlightedReference],
  );

  return (
    <CanvasContext.Provider value={api}>
      <div ref={flowRootRef} className="relative h-full w-full">
      {(fileDropActive || uploadingCount > 0) && (
        <div
          className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center transition-colors ${
            fileDropActive ? 'bg-black/45' : 'bg-black/25'
          }`}
        >
          <div className="rounded-xl border border-white/25 bg-[#16161a]/90 px-5 py-3 text-center shadow-xl backdrop-blur-sm">
            <p className="text-sm font-medium text-white">
              {uploadingCount > 0 ? 'Uploading…' : 'Drop image, video, or audio'}
            </p>
            <p className="mt-1 text-[11px] text-white/45">
              PNG, JPEG, WebP, GIF, MP4, WebM, MP3, WAV, OGG, M4A · up to 100 MB
            </p>
          </div>
        </div>
      )}
      {atlasDryRunEnabled && (
        <div className="pointer-events-none absolute left-3 top-3 z-30 max-w-md rounded-lg border border-amber-500/35 bg-amber-950/90 px-3 py-2 shadow-lg backdrop-blur-sm">
          <p className="text-[12px] font-medium text-amber-200">Atlas dry run enabled</p>
          <p className="mt-0.5 text-[11px] text-amber-200/70">
            API nodes will preview requests without calling Atlas. Turn off in Settings.
          </p>
        </div>
      )}
      <ReactFlow
        className={
          [
            connectionDrag ? 'templit-connecting' : '',
            reconnectingEdgeId ? 'templit-wire-reconnect' : '',
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={{ type: 'templit', interactionWidth: 20 }}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        onReconnect={onReconnect}
        onReconnectStart={onReconnectStart}
        onReconnectEnd={onReconnectEnd}
        reconnectRadius={12}
        onPaneContextMenu={onPaneContextMenu}
        onDragOver={onCanvasDragOver}
        onDragLeave={onCanvasDragLeave}
        onDrop={onCanvasFileDrop}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        isValidConnection={isValidConnection}
        selectionOnDrag
        selectionMode={SelectionMode.Partial}
        panOnDrag={[1]}
        panOnScroll
        panOnScrollMode={PanOnScrollMode.Free}
        zoomOnScroll={false}
        fitView
        minZoom={CANVAS_MIN_ZOOM}
        maxZoom={CANVAS_MAX_ZOOM}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="#222228" />
        <MiniMap
          pannable
          zoomable
          bgColor="#101013"
          maskColor="rgba(10,10,12,0.7)"
          nodeColor="#2a2a31"
        />
      </ReactFlow>
      </div>

      <NodeSearchMenu
        open={menu !== null}
        x={menu?.screenX ?? 0}
        y={menu?.screenY ?? 0}
        items={menuItems}
        connectPortType={connectPortType}
        onSelect={(item) => {
          if (!menu) return;
          placeNode(item, { x: menu.flowX, y: menu.flowY }, menu.connectFilter);
        }}
        onClose={() => setMenu(null)}
      />
    </CanvasContext.Provider>
  );
});

const FlowCanvas = forwardRef<FlowCanvasHandle, FlowCanvasProps>(function FlowCanvas(props, ref) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} ref={ref} />
    </ReactFlowProvider>
  );
});

export default FlowCanvas;
