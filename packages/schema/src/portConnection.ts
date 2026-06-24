import { NodeType } from './builtins';
import { isImageReferencesPortForNode } from './imageReferenceLimits';
import { parsePortType, portTypesMatch, type PortTypeId } from './ports';
import { isVideoMediaMultiPort } from './videoReferenceLimits';

export interface PortConnectTarget {
  nodeType: string;
  portId: string;
  imageInputCount?: number;
  params?: Record<string, unknown>;
}

/**
 * Whether `sourceType` may wire into a target port.
 * Array ports accept scalars or arrays of the same base type.
 * Legacy multi-wire scalar aggregate ports (image/video refs) accept the same.
 */
export function portTypesConnect(
  sourceType: PortTypeId,
  targetType: PortTypeId,
  target?: PortConnectTarget,
): boolean {
  if (portTypesMatch(sourceType, targetType)) return true;

  const src = parsePortType(sourceType);
  const tgt = parsePortType(targetType);

  if (tgt.isArray && src.base === tgt.base) return true;

  if (
    target &&
    !tgt.isArray &&
    src.base === tgt.base &&
    isLegacyMultiWireScalarPort(target)
  ) {
    return true;
  }

  return false;
}

/** Multi-wire scalar ports kept for first/last-frame pairs and similar. */
function isLegacyMultiWireScalarPort(target: PortConnectTarget): boolean {
  const imageInputCount = target.imageInputCount ?? Math.max(0, Number(target.params?.imageInputs) || 0);
  if (isImageReferencesPortForNode(target.nodeType, target.portId, imageInputCount)) return true;
  if (target.nodeType === NodeType.VideoGenerator && target.params) {
    return isVideoMediaMultiPort(target.portId, target.params);
  }
  return false;
}

/**
 * Ports that accept multiple wires and combine values into one array.
 * Includes explicit array port types and legacy multi-wire reference ports.
 */
export function isMultiWireInputPort(
  nodeType: string,
  portId: string,
  params: Record<string, unknown>,
  portType: PortTypeId,
): boolean {
  if (parsePortType(portType).isArray) return true;
  const imageInputCount = Math.max(0, Number(params.imageInputs) || 0);
  if (isImageReferencesPortForNode(nodeType, portId, imageInputCount)) return true;
  if (nodeType === NodeType.VideoGenerator && isVideoMediaMultiPort(portId, params)) return true;
  return false;
}

/** Scalar array form for a port type (`image` → `image[]`). */
export function arrayPortType(type: PortTypeId): PortTypeId {
  const { base, isArray } = parsePortType(type);
  return isArray ? type : (`${base}[]` as PortTypeId);
}
