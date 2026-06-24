import { isPortTypeId, portTypeLabel, type PortSpec, type PortTypeId } from './ports';
import { parseModelRef } from './models';
import {
  defaultVideoApiInputPortsFromConfig,
  videoFamilySupportsAudioReferences,
} from './atlasRouting';
import { videoModelFamilyKey } from './videoModelFamilies';
import { IMAGE_REFERENCES_PORT_LABEL } from './imageReferenceLimits';
import type { NodeInstance, WorkflowInterface } from './workflow';
import {
  readWorkflowHubBindings,
} from './workflowHub';

/** Built-in node type ids. */
export const NodeType = {
  Text: 'text',
  Assistant: 'assistant',
  ImageGenerator: 'image-generator',
  VideoGenerator: 'video-generator',
  CombineText: 'combine-text',
  SplitText: 'split-text',
  MakeArray: 'make-array',
  SplitArray: 'split-array',
  Router: 'router',
  WorkflowInput: 'workflow-input',
  WorkflowOutput: 'workflow-output',
  /** Catch-all hub — drag wires from here to assign workflow inputs. */
  WorkflowInputs: 'workflow-inputs',
  /** Catch-all hub — drag wires here to assign workflow outputs. */
  WorkflowOutputs: 'workflow-outputs',
  Subworkflow: 'workflow',
  /** Uploaded or library image asset — outputs a wired `image` port. */
  MediaImage: 'media-image',
  /** Uploaded or library video asset — outputs a wired `video` port. */
  MediaVideo: 'media-video',
  /** Uploaded or library audio asset — outputs a wired `audio` port. */
  MediaAudio: 'media-audio',
} as const;

export type BuiltinNodeType = (typeof NodeType)[keyof typeof NodeType];

export interface ResolvedPorts {
  inputs: PortSpec[];
  outputs: PortSpec[];
}

function paramString(node: NodeInstance, key: string, fallback: string): string {
  const v = node.params[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

function paramPortType(node: NodeInstance, key: string): PortTypeId {
  const v = node.params[key];
  return typeof v === 'string' && isPortTypeId(v) ? v : 'string';
}

function paramCount(node: NodeInstance, key: string, min: number, fallback: number): number {
  return Math.max(min, Number(node.params[key]) || fallback);
}

function subworkflowInterface(node: NodeInstance): WorkflowInterface {
  const iface = node.params.interface as WorkflowInterface | undefined;
  if (iface && Array.isArray(iface.inputs) && Array.isArray(iface.outputs)) return iface;
  return { inputs: [], outputs: [] };
}

/**
 * Resolve the declared ports for a node instance.
 * Some node types have dynamic ports driven by params
 * (Assistant image inputs, workflow I/O names, nested workflow interfaces).
 */
export function getPortsForNode(node: NodeInstance): ResolvedPorts {
  switch (node.type) {
    case NodeType.Text:
      return {
        inputs: [],
        outputs: [{ id: 'text', label: 'Text', type: 'string' }],
      };

    case NodeType.Assistant: {
      const imageInputs = Math.max(0, Number(node.params.imageInputs) || 0);
      const inputs: PortSpec[] = [
        { id: 'prompt', label: 'Prompt', type: 'string', required: true },
        { id: 'system', label: 'System Prompt', type: 'string' },
      ];
      for (let i = 1; i <= imageInputs; i++) {
        const isRefs = imageInputs === 1 && i === 1;
        inputs.push({
          id: `image_${i}`,
          label: isRefs ? IMAGE_REFERENCES_PORT_LABEL : `Image ${i}`,
          type: isRefs ? 'image[]' : 'image',
        });
      }
      return {
        inputs,
        outputs: [{ id: 'text', label: 'Text', type: 'string' }],
      };
    }

    case NodeType.ImageGenerator: {
      const imageInputs = Math.max(0, Number(node.params.imageInputs) || 0);
      const inputs: PortSpec[] = [
        { id: 'prompt', label: 'Prompt', type: 'string', required: true },
      ];
      for (let i = 1; i <= imageInputs; i++) {
        const isRefs = imageInputs === 1 && i === 1;
        inputs.push({
          id: `image_${i}`,
          label: isRefs ? IMAGE_REFERENCES_PORT_LABEL : `Image ${i}`,
          type: isRefs ? 'image[]' : 'image',
        });
      }
      return {
        inputs,
        outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      };
    }

    case NodeType.VideoGenerator: {
      const imageInputs = Math.max(0, Number(node.params.imageInputs) || 0);
      const videoInputs = Math.max(0, Number(node.params.videoInputs) || 0);
      let audioInputs = Math.max(0, Number(node.params.audioInputs) || 0);
      const model = typeof node.params.model === 'string' ? node.params.model : '';
      const parsed = parseModelRef(model);
      if (parsed && !videoFamilySupportsAudioReferences(videoModelFamilyKey(parsed.model))) {
        audioInputs = 0;
      }
      const inputs: PortSpec[] = [
        { id: 'prompt', label: 'Prompt', type: 'string', required: true },
      ];

      for (let i = 1; i <= imageInputs; i++) {
        let label = 'First frame';
        const isRefs = imageInputs >= 3 && i === 3;
        const isMulti = imageInputs === 1 && i === 1;
        if (i === 2) label = 'Last frame';
        else if (isRefs) label = 'Reference Images';
        else if (i > 3) label = `Image ${i}`;
        else if (isMulti) label = 'Reference Images';
        inputs.push({
          id: `image_${i}`,
          label,
          type: isRefs || isMulti ? 'image[]' : 'image',
        });
      }

      for (let i = 1; i <= videoInputs; i++) {
        const isRefs = videoInputs === 1;
        inputs.push({
          id: `video_${i}`,
          label: isRefs ? 'Reference Videos' : `Video ${i}`,
          type: isRefs ? 'video[]' : 'video',
        });
      }

      for (let i = 1; i <= audioInputs; i++) {
        const isRefs = audioInputs === 1;
        inputs.push({
          id: `audio_${i}`,
          label: isRefs ? 'Reference Audio' : `Audio ${i}`,
          type: isRefs ? 'audio[]' : 'audio',
        });
      }

      return {
        inputs,
        outputs: [{ id: 'video', label: 'Video', type: 'video' }],
      };
    }

    case NodeType.CombineText: {
      const inputCount = paramCount(node, 'inputCount', 2, 2);
      const inputs: PortSpec[] = [];
      for (let i = 1; i <= inputCount; i++) {
        inputs.push({ id: `text_${i}`, label: `Text ${i}`, type: 'string' });
      }
      return {
        inputs,
        outputs: [{ id: 'text', label: 'Text', type: 'string' }],
      };
    }

    case NodeType.SplitText:
      return {
        inputs: [{ id: 'text', label: 'Text', type: 'string', required: true }],
        outputs: [{ id: 'array', label: 'Text', type: 'string[]' }],
      };

    case NodeType.MakeArray: {
      const inputCount = paramCount(node, 'inputCount', 1, 2);
      const inputs: PortSpec[] = [];
      for (let i = 1; i <= inputCount; i++) {
        inputs.push({ id: `text_${i}`, label: `Text ${i}`, type: 'string' });
      }
      return {
        inputs,
        outputs: [{ id: 'array', label: 'Text', type: 'string[]' }],
      };
    }

    case NodeType.SplitArray: {
      const itemCount =
        node.params.itemCount !== undefined
          ? paramCount(node, 'itemCount', 0, 0)
          : paramCount(node, 'outputCount', 0, 0);
      const outputs: PortSpec[] = [];
      for (let i = 1; i <= itemCount; i++) {
        outputs.push({ id: `item_${i}`, label: 'Text', type: 'string' });
      }
      return {
        inputs: [{ id: 'array', label: 'Text', type: 'string[]', required: true }],
        outputs,
      };
    }

    case NodeType.Router: {
      const raw = node.params.routedType;
      const routed =
        typeof raw === 'string' && raw.length > 0 && isPortTypeId(raw) ? raw : null;
      const type = routed ?? 'string';
      const label = routed ? portTypeLabel(routed) : 'In';
      const outLabel = routed ? portTypeLabel(routed) : 'Out';
      return {
        inputs: [{ id: 'value', label, type, required: true }],
        outputs: [{ id: 'value', label: outLabel, type }],
      };
    }

    case NodeType.WorkflowInput:
      return {
        inputs: [],
        outputs: [
          {
            id: 'value',
            label: paramString(node, 'name', 'Input'),
            type: paramPortType(node, 'type'),
          },
        ],
      };

    case NodeType.WorkflowOutput:
      return {
        inputs: [
          {
            id: 'value',
            label: paramString(node, 'name', 'Output'),
            type: paramPortType(node, 'type'),
            required: true,
          },
        ],
        outputs: [],
      };

    case NodeType.WorkflowInputs: {
      const bindings = readWorkflowHubBindings(node.params);
      const outputs: PortSpec[] = bindings.map((b) => ({
        id: b.portId,
        label: b.name.trim() || 'Input',
        type: b.type,
      }));
      return { inputs: [], outputs };
    }

    case NodeType.WorkflowOutputs: {
      const bindings = readWorkflowHubBindings(node.params);
      const inputs: PortSpec[] = bindings.map((b) => ({
        id: b.portId,
        label: b.name.trim() || 'Output',
        type: b.type,
        required: true,
      }));
      return { inputs, outputs: [] };
    }

    case NodeType.Subworkflow: {
      const iface = subworkflowInterface(node);
      return {
        inputs: iface.inputs.map((p) => ({
          id: p.name,
          label: p.name,
          type: p.type,
          required: p.required,
        })),
        outputs: iface.outputs.map((p) => ({ id: p.name, label: p.name, type: p.type })),
      };
    }

    case NodeType.MediaImage:
      return {
        inputs: [],
        outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      };

    case NodeType.MediaVideo:
      return {
        inputs: [],
        outputs: [{ id: 'video', label: 'Video', type: 'video' }],
      };

    case NodeType.MediaAudio:
      return {
        inputs: [],
        outputs: [{ id: 'audio', label: 'Audio', type: 'audio' }],
      };

    default:
      return { inputs: [], outputs: [] };
  }
}
