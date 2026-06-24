'use client';

import { memo, useLayoutEffect, useState } from 'react';
import {
  BaseEdge,
  getBezierPath,
  Position,
  useConnection,
  type EdgeProps,
} from '@xyflow/react';
import {
  pointOnPathFromEnd,
  WIRE_DETACH_OFFSET_PX,
  type WirePathEnd,
} from '@/lib/flow/wireDetach';
import { useCanvasApi } from '../context';

const DETACH_RADIUS = 12;

const oppositePosition: Record<Position, Position> = {
  [Position.Left]: Position.Right,
  [Position.Right]: Position.Left,
  [Position.Top]: Position.Bottom,
  [Position.Bottom]: Position.Top,
};

function DetachHotspot({
  cx,
  cy,
  onMouseDown,
}: {
  cx: number;
  cy: number;
  onMouseDown: (event: React.MouseEvent<SVGCircleElement>) => void;
}) {
  return (
    <circle
      className="templit-wire-detach"
      cx={cx}
      cy={cy}
      r={DETACH_RADIUS}
      onMouseDown={onMouseDown}
    />
  );
}

function TemplitEdge(props: EdgeProps) {
  const { startWireDetach, reconnectingEdgeId, reconnectingHandle } = useCanvasApi();
  const {
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    style,
    markerEnd,
    markerStart,
  } = props;

  const { inProgress, to } = useConnection();

  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  const [startHotspot, setStartHotspot] = useState<{ x: number; y: number } | null>(null);
  const [endHotspot, setEndHotspot] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    setStartHotspot(pointOnPathFromEnd(edgePath, 'start', WIRE_DETACH_OFFSET_PX));
    setEndHotspot(pointOnPathFromEnd(edgePath, 'end', WIRE_DETACH_OFFSET_PX));
  }, [edgePath]);

  const unplug =
    (pathEnd: WirePathEnd) => (event: React.MouseEvent<SVGCircleElement>) => {
      startWireDetach(id, pathEnd, event);
    };

  const isReconnecting = id === reconnectingEdgeId && reconnectingHandle && inProgress;

  if (isReconnecting) {
    // Anchored at the port that stays connected; free end follows the cursor (power-cord drag).
    const fixedX = reconnectingHandle === 'source' ? sourceX : targetX;
    const fixedY = reconnectingHandle === 'source' ? sourceY : targetY;
    const fixedPosition = reconnectingHandle === 'source' ? sourcePosition : targetPosition;
    const [stubPath] = getBezierPath({
      sourceX: fixedX,
      sourceY: fixedY,
      sourcePosition: fixedPosition,
      targetX: to.x,
      targetY: to.y,
      targetPosition: oppositePosition[fixedPosition],
    });

    return (
      <BaseEdge
        id={id}
        path={stubPath}
        style={style}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={20}
      />
    );
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={style}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={20}
      />
      {startHotspot && (
        <DetachHotspot cx={startHotspot.x} cy={startHotspot.y} onMouseDown={unplug('start')} />
      )}
      {endHotspot && (
        <DetachHotspot cx={endHotspot.x} cy={endHotspot.y} onMouseDown={unplug('end')} />
      )}
    </>
  );
}

export default memo(TemplitEdge);
