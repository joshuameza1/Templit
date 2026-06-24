import { NodeType } from './builtins';
import { imageModelFamilyKey } from './imageModelFamilies';
import { maxImageReferencesForHiggsfieldModel } from './higgsfieldImage';
import { parseModelRef, ProviderId } from './models';

/** Node types that expose a multi-wire References port when `imageInputs === 1`. */
export function nodeSupportsImageReferencesPort(nodeType: string): boolean {
  return nodeType === NodeType.ImageGenerator || nodeType === NodeType.Assistant;
}

/** True when a node's port accepts multiple image wires on one References handle. */
export function isImageReferencesPortForNode(
  nodeType: string,
  portId: string,
  imageInputCount = 1,
): boolean {
  return nodeSupportsImageReferencesPort(nodeType) && isImageReferencesPort(portId, imageInputCount);
}

/** Max reference images for the selected model. */
export function maxImageReferencesForModel(modelRef: string): number {
  const parsed = parseModelRef(modelRef);
  if (parsed?.provider === ProviderId.Higgsfield) {
    return maxImageReferencesForHiggsfieldModel(modelRef);
  }
  return maxImageReferencesForAtlasModel(modelRef);
}

/** Max reference images for the selected API model (Nano Banana–oriented defaults). */
export function maxImageReferencesForAtlasModel(modelRef: string): number {
  const parsed = parseModelRef(modelRef);
  if (!parsed || parsed.provider !== ProviderId.AtlasCloud) return 4;

  const family = imageModelFamilyKey(parsed.model);
  if (family === 'google/nano-banana-2') return 14;
  if (family === 'google/nano-banana-pro') return 10;
  if (family.startsWith('openai/gpt-image')) return 4;
  return 4;
}

/** True when an Image Generator port accepts multiple image wires. */
export function isImageReferencesPort(
  portId: string,
  imageInputCount = 1,
): boolean {
  return imageInputCount === 1 && portId === 'image_1';
}

/** Label for the multi-wire image reference input on image generators. */
export const IMAGE_REFERENCES_PORT_LABEL = 'Reference Images';
