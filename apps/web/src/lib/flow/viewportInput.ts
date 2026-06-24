import { useEffect, type RefObject } from 'react';
import { useReactFlow } from '@xyflow/react';

export const CANVAS_MIN_ZOOM = 0.1;
export const CANVAS_MAX_ZOOM = 2.5;

/** Physical scroll wheel vs trackpad two-finger scroll (wheel events without ctrlKey). */
export function isMouseWheelEvent(event: WheelEvent): boolean {
  if (event.ctrlKey) return false;

  if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return true;

  const absX = Math.abs(event.deltaX);
  const absY = Math.abs(event.deltaY);

  if (absX > 2 && absY > 2) return false;
  if (absY >= 50) return true;

  return false;
}

function clampZoom(zoom: number, minZoom: number, maxZoom: number): number {
  return Math.min(maxZoom, Math.max(minZoom, zoom));
}

function wheelZoomDelta(event: WheelEvent): number {
  const factor = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
  return -event.deltaY * factor;
}

function isInsideNoWheel(event: Event): boolean {
  return !!(event.target as Element | null)?.closest('.nowheel');
}

/** Mouse wheel zoom at cursor while panOnScroll keeps trackpad two-finger pan. */
export function useCanvasViewportInput(
  rootRef: RefObject<HTMLElement | null>,
  minZoom = CANVAS_MIN_ZOOM,
  maxZoom = CANVAS_MAX_ZOOM,
): void {
  const { getViewport, setViewport } = useReactFlow();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const pane = root.querySelector('.react-flow__pane');
    if (!pane) return;

    const onWheel = (event: Event) => {
      const wheel = event as WheelEvent;
      if (!isMouseWheelEvent(wheel) || isInsideNoWheel(wheel)) return;

      wheel.preventDefault();
      wheel.stopImmediatePropagation();

      const { x, y, zoom } = getViewport();
      const nextZoom = clampZoom(zoom * 2 ** wheelZoomDelta(wheel), minZoom, maxZoom);

      const rect = pane.getBoundingClientRect();
      const px = wheel.clientX - rect.left;
      const py = wheel.clientY - rect.top;
      const flowX = (px - x) / zoom;
      const flowY = (py - y) / zoom;

      setViewport({
        x: px - flowX * nextZoom,
        y: py - flowY * nextZoom,
        zoom: nextZoom,
      });
    };

    const preventMiddleClickDefault = (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };

    pane.addEventListener('wheel', onWheel, { capture: true, passive: false });
    root.addEventListener('auxclick', preventMiddleClickDefault);
    root.addEventListener('mousedown', preventMiddleClickDefault);

    return () => {
      pane.removeEventListener('wheel', onWheel, { capture: true });
      root.removeEventListener('auxclick', preventMiddleClickDefault);
      root.removeEventListener('mousedown', preventMiddleClickDefault);
    };
  }, [rootRef, getViewport, setViewport, minZoom, maxZoom]);
}
