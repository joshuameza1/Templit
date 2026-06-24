import { atlasGenerateVideo } from '@templit/atlascloud';
import {
  collectWiredVideoMedia,
  portValueToString,
  type PortInputEdge,
  type PortValue,
} from '@templit/engine';
import type { NodeExecutor, NodeOutputs } from '@templit/engine';
import {
  catalogPathsFromVideoVariants,
  GENERATION_EXECUTION_META_KEY,
  parseModelRef,
  ProviderId,
  routeAtlasVideoGeneration,
  videoModelFamilyKey,
  videoVariantsFromEntry,
} from '@templit/schema';
import { atlasDryRunMediaOutput, atlasDryRunPreview } from '../atlasDryRun';

export const videoGeneratorExecutor: NodeExecutor = async ({ node, inputs, inputEdges, ctx }) => {
  const rawModel = typeof node.params.model === 'string' ? node.params.model : '';
  const parsed = parseModelRef(rawModel);
  if (!parsed) {
    throw new Error('Video Generator has no model selected');
  }

  const typedInputs = inputs as Record<string, PortValue | undefined>;
  const edgesByPort = inputEdges as Record<string, PortInputEdge[]> | undefined;
  const media = collectWiredVideoMedia(typedInputs, edgesByPort);

  const wiredPrompt = portValueToString(inputs.prompt as PortValue | undefined);
  const prompt = wiredPrompt.trim();
  if (!prompt && media.images.length === 0 && media.videos.length === 0) {
    throw new Error('Video Generator prompt is empty — connect a Text node to the Prompt port');
  }

  if (parsed.provider === ProviderId.AtlasCloud) {
    const familyKey = videoModelFamilyKey(parsed.model);
    const storedVariants =
      typeof node.params.videoVariants === 'object' && node.params.videoVariants !== null
        ? (node.params.videoVariants as {
            textToVideo?: string;
            imageToVideo?: string;
            referenceToVideo?: string;
          })
        : videoVariantsFromEntry(undefined);

    const route = routeAtlasVideoGeneration(
      familyKey,
      node.params,
      media,
      catalogPathsFromVideoVariants(storedVariants),
    );

    const requestBody: Record<string, unknown> = {
      model: route.modelPath,
      prompt: prompt || 'Generate video',
      ...route.body,
    };

    if (ctx.atlasDryRun) {
      void ctx.reportNodeProgress?.(node.id, { message: 'Atlas dry run — request not sent' });
      return atlasDryRunMediaOutput(
        atlasDryRunPreview('generateVideo', route.modelPath, requestBody),
      );
    }

    const apiKey = await ctx.getCredential(ProviderId.AtlasCloud);
    if (!apiKey) {
      throw new Error('No Atlas Cloud API key configured (Settings → Atlas Cloud)');
    }

    const result = await atlasGenerateVideo(apiKey, {
      model: route.modelPath,
      prompt: prompt || 'Generate video',
      ...route.body,
      onProgress: (update) => {
        void ctx.reportNodeProgress?.(node.id, { message: update.message });
      },
    });

    let url = result.url;
    if (ctx.persistRemoteAsset) {
      url = await ctx.persistRemoteAsset({
        nodeId: node.id,
        url: result.url,
        mime: 'video/mp4',
      });
    }

    return {
      video: { kind: 'asset', url, mime: 'video/mp4' },
      [GENERATION_EXECUTION_META_KEY]: {
        prompt,
        model: route.modelPath,
      },
    } as unknown as NodeOutputs;
  }

  throw new Error(`Video provider "${parsed.provider}" is not supported yet`);
};
