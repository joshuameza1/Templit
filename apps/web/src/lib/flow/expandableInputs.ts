import {
  NodeType,
  parseModelRef,
  parsePortType,
  portTypesMatch,
  videoModelFamilyKey,
  videoFamilySupportsAudioReferences,
  type PortTypeId,
} from '@templit/schema';

const EXPANDABLE_STRING_NODES = new Set<string>([NodeType.CombineText, NodeType.MakeArray]);
const EXPANDABLE_IMAGE_NODES = new Set<string>([
  NodeType.ImageGenerator,
  NodeType.VideoGenerator,
  NodeType.Assistant,
]);
const EXPANDABLE_VIDEO_NODES = new Set<string>([NodeType.VideoGenerator]);
const EXPANDABLE_AUDIO_NODES = new Set<string>([NodeType.VideoGenerator]);

function videoGeneratorSupportsAudio(params?: Record<string, unknown>): boolean {
  if (!params) return true;
  const model = typeof params.model === 'string' ? params.model : '';
  const parsed = parseModelRef(model);
  if (!parsed) return true;
  return videoFamilySupportsAudioReferences(videoModelFamilyKey(parsed.model));
}

export function supportsExpandableInputs(nodeType: string): boolean {
  return (
    EXPANDABLE_STRING_NODES.has(nodeType) ||
    EXPANDABLE_IMAGE_NODES.has(nodeType) ||
    EXPANDABLE_VIDEO_NODES.has(nodeType) ||
    EXPANDABLE_AUDIO_NODES.has(nodeType)
  );
}

/** Dragging from a source handle can add a new compatible input on these nodes. */
export function canAddCompatibleInput(
  nodeType: string,
  dragPortType: PortTypeId,
  dragHandleKind: 'source' | 'target',
  params?: Record<string, unknown>,
): boolean {
  if (dragHandleKind !== 'source') return false;
  const dragBase = parsePortType(dragPortType).base;
  if (EXPANDABLE_IMAGE_NODES.has(nodeType) && dragBase === 'image') {
    return true;
  }
  if (EXPANDABLE_VIDEO_NODES.has(nodeType) && dragBase === 'video') {
    return true;
  }
  if (EXPANDABLE_AUDIO_NODES.has(nodeType) && dragBase === 'audio') {
    return !videoGeneratorSupportsAudio(params) ? false : true;
  }
  if (!EXPANDABLE_STRING_NODES.has(nodeType)) return false;
  return portTypesMatch('string', dragPortType);
}

export interface ExpandableInputNext {
  paramsPatch: Record<string, unknown>;
  portId: string;
}

export function expandableInputCount(nodeType: string, params: Record<string, unknown>): number {
  if (nodeType === NodeType.ImageGenerator || nodeType === NodeType.Assistant) {
    return Math.max(0, Number(params.imageInputs) || 0);
  }
  if (nodeType === NodeType.VideoGenerator) {
    const audioInputs = videoGeneratorSupportsAudio(params)
      ? Math.max(0, Number(params.audioInputs) || 0)
      : 0;
    return (
      Math.max(0, Number(params.imageInputs) || 0) +
      Math.max(0, Number(params.videoInputs) || 0) +
      audioInputs
    );
  }
  return Number(params.inputCount) || 0;
}

export function nextExpandableInputPort(
  nodeType: string,
  params: Record<string, unknown>,
  dragPortType?: PortTypeId,
): ExpandableInputNext | null {
  switch (nodeType) {
    case NodeType.CombineText: {
      const count = Math.max(2, Number(params.inputCount) || 2);
      return { paramsPatch: { inputCount: count + 1 }, portId: `text_${count + 1}` };
    }
    case NodeType.MakeArray: {
      const count = Math.max(1, Number(params.inputCount) || 1);
      return { paramsPatch: { inputCount: count + 1 }, portId: `text_${count + 1}` };
    }
    case NodeType.ImageGenerator:
    case NodeType.Assistant: {
      const count = Math.max(0, Number(params.imageInputs) || 0);
      if (count >= 1) {
        return { paramsPatch: {}, portId: 'image_1' };
      }
      return { paramsPatch: { imageInputs: 1 }, portId: 'image_1' };
    }
    case NodeType.VideoGenerator: {
      if (dragPortType === 'video') {
        const count = Math.max(0, Number(params.videoInputs) || 0);
        if (count >= 1) return { paramsPatch: {}, portId: 'video_1' };
        return { paramsPatch: { videoInputs: 1 }, portId: 'video_1' };
      }
      if (dragPortType === 'audio') {
        if (!videoGeneratorSupportsAudio(params)) return null;
        const count = Math.max(0, Number(params.audioInputs) || 0);
        if (count >= 1) return { paramsPatch: {}, portId: 'audio_1' };
        return { paramsPatch: { audioInputs: 1 }, portId: 'audio_1' };
      }
      const count = Math.max(0, Number(params.imageInputs) || 0);
      if (count >= 3) {
        if (count === 3) return { paramsPatch: {}, portId: 'image_3' };
        return { paramsPatch: { imageInputs: count + 1 }, portId: `image_${count + 1}` };
      }
      if (count >= 2) {
        return { paramsPatch: { imageInputs: 3 }, portId: 'image_3' };
      }
      if (count >= 1) return { paramsPatch: {}, portId: 'image_1' };
      return { paramsPatch: { imageInputs: 1 }, portId: 'image_1' };
    }
    default:
      return null;
  }
}
