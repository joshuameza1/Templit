import { NodeType } from './builtins';
import { isPortTypeId, portTypesMatch, type PortTypeId } from './ports';
import type { NodeInstance } from './workflow';

export function isRouterNode(type: string): boolean {
  return type === NodeType.Router;
}

export function routerRoutedType(node: NodeInstance): PortTypeId | null {
  const raw = node.params.routedType;
  if (typeof raw !== 'string' || raw.length === 0 || !isPortTypeId(raw)) return null;
  return raw;
}

/** Router input accepts the first wire of any type, then locks to that type. */
export function routerInputAccepts(node: NodeInstance, sourceType: PortTypeId): boolean {
  if (!isRouterNode(node.type)) return false;
  const routed = routerRoutedType(node);
  if (!routed) return true;
  return portTypesMatch(routed, sourceType);
}

export function routerOutputType(node: NodeInstance): PortTypeId | null {
  return routerRoutedType(node);
}
