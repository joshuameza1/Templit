'use client';

import type { NodeProps } from '@xyflow/react';
import { getPortsForNode, portTypeLabel, routerRoutedType } from '@templit/schema';
import type { CanvasNode } from '@/lib/flow/convert';
import { toNodeInstance } from '@/lib/flow/convert';
import { NodeCard } from '../NodeCard';

/** Compact pass-through — type locks from the first wire (in or out). */
export default function RouterNode(props: NodeProps<CanvasNode>) {
  const node = toNodeInstance({
    id: props.id,
    type: props.type,
    position: { x: 0, y: 0 },
    data: props.data,
  });
  const routed = routerRoutedType(node);
  const ports = getPortsForNode(node);

  return (
    <div className="templit-router-node">
      <NodeCard
      nodeId={props.id}
      title={routed ? portTypeLabel(routed) : 'Router'}
      inputs={ports.inputs}
      outputs={ports.outputs}
      portsUnrouted={!routed}
      portsMinimal
      width={80}
    />
    </div>
  );
}
