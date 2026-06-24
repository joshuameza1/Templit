import { atlasGenerateImage } from '@templit/atlascloud';
import { higgsfieldGenerateImageFromUrls } from '@templit/higgsfield';
import {
  collectImageReferences,
  mentionNodeIdsInDocument,
  resolveImagePromptReferences,
  resolveImageReferenceFromNode,
  wiredImageInputsFromRecord,
  wiredImageReferences,
  type PortInputEdge,
  type PortValue,
} from '@templit/engine';
import type { NodeExecutor } from '@templit/engine';
import {
  getNodeDisplayName,
  getPortsForNode,
  GENERATION_EXECUTION_META_KEY,
  higgsfieldResolutionFlag,
  imageVariantsFromEntry,
  parseImageAspectRatio,
  parseImageResolutionTier,
  parseModelRef,
  ProviderId,
  resolveAtlasImageRequestParams,
  prepareHiggsfieldPrompt,
  resolveImageDimensions,
  resolveImageModelForRun,
  resolveGeneratorPromptFromDocument,
} from '@templit/schema';
import { atlasDryRunMediaOutput, atlasDryRunPreview } from '../atlasDryRun';

export const imageGeneratorExecutor: NodeExecutor = async ({ node, inputs, inputEdges, ctx }) => {
  const rawModel = typeof node.params.model === 'string' ? node.params.model : '';
  const parsed = parseModelRef(rawModel);
  if (!parsed) {
    throw new Error('Image Generator has no model selected');
  }

  const portLabels = Object.fromEntries(
    getPortsForNode(node).inputs
      .filter((p) => p.id.startsWith('image_'))
      .map((p) => [p.id, p.label]),
  );
  const typedInputs = inputs as Record<string, PortValue | undefined>;
  const edgesByPort = inputEdges as Record<string, PortInputEdge[]> | undefined;
  const imagePorts = getPortsForNode(node).inputs.filter((p) => p.id.startsWith('image_'));

  let wired = imagePorts.flatMap((port) =>
    wiredImageReferences(port.id, typedInputs, edgesByPort?.[port.id]),
  );
  if (wired.length === 0) {
    wired = wiredImageInputsFromRecord(typedInputs, portLabels);
  }

  const rawPrompt =
    (typeof inputs.prompt === 'string' ? inputs.prompt : '').trim() ||
    (ctx.document ? resolveGeneratorPromptFromDocument(ctx.document, node.id)?.trim() : '') ||
    '';
  if (!rawPrompt && wired.length === 0) {
    throw new Error(
      'Image Generator prompt is empty — connect a Text node to the Prompt port',
    );
  }

  const resolveMention =
    ctx.document && ctx.nodeOutputs
      ? (nodeId: string) =>
          resolveImageReferenceFromNode(ctx.document!, nodeId, ctx.nodeOutputs!)
      : undefined;

  const resolvedImageRefs = collectImageReferences(rawPrompt, wired, resolveMention).filter(
    (ref) => ref.url,
  );
  const imageUrls = resolvedImageRefs.map((ref) => ref.url);
  const hasReferenceImages = imageUrls.length > 0;

  const effectivePrompt = (
    resolveImagePromptReferences(rawPrompt, wired, resolveMention).prompt || rawPrompt
  ).trim();

  if (parsed.provider === ProviderId.AtlasCloud) {
    const storedVariants =
      typeof node.params.imageVariants === 'object' && node.params.imageVariants !== null
        ? (node.params.imageVariants as { textToImage?: string; imageToImage?: string })
        : imageVariantsFromEntry(undefined);

    const atlasModel = resolveImageModelForRun(
      parsed.model,
      hasReferenceImages,
      storedVariants,
    );

    const atlasImage = resolveAtlasImageRequestParams(atlasModel, node.params);
    const atlasDims = resolveImageDimensions(node.params, 'api');

    const requestBody: Record<string, unknown> = {
      model: atlasModel,
      prompt: effectivePrompt,
    };
    if (atlasImage.size) requestBody.size = atlasImage.size;
    if (atlasImage.aspect_ratio) requestBody.aspect_ratio = atlasImage.aspect_ratio;
    if (atlasImage.resolution) requestBody.resolution = atlasImage.resolution;
    if (hasReferenceImages) {
      requestBody.images = imageUrls;
      requestBody.image = imageUrls[0];
      requestBody.image_url = imageUrls[0];
      if (imageUrls.length > 1) requestBody.images_list = imageUrls;
    }

    if (ctx.atlasDryRun) {
      void ctx.reportNodeProgress?.(node.id, { message: 'Atlas dry run — request not sent' });
      return atlasDryRunMediaOutput(atlasDryRunPreview('generateImage', atlasModel, requestBody));
    }

    const apiKey = await ctx.getCredential(ProviderId.AtlasCloud);
    if (!apiKey) {
      throw new Error('No Atlas Cloud API key configured (Settings → Atlas Cloud)');
    }

    const result = await atlasGenerateImage(apiKey, {
      model: atlasModel,
      prompt: effectivePrompt,
      size: atlasImage.size,
      aspect_ratio: atlasImage.aspect_ratio,
      resolution: atlasImage.resolution,
      images: hasReferenceImages ? imageUrls : undefined,
      onProgress: (update) => {
        void ctx.reportNodeProgress?.(node.id, { message: update.message });
      },
    });

    let url = result.url;
    if (ctx.persistRemoteAsset) {
      url = await ctx.persistRemoteAsset({
        nodeId: node.id,
        url: result.url,
        mime: 'image/png',
      });
    }

    return {
      image: { kind: 'asset', url, mime: 'image/png' },
      [GENERATION_EXECUTION_META_KEY]: {
        prompt: effectivePrompt,
        width: atlasDims.width,
        height: atlasDims.height,
        model: atlasModel,
      },
    } as unknown as import('@templit/engine').NodeOutputs;
  }

  if (parsed.provider === ProviderId.Higgsfield) {
    const aspect = parseImageAspectRatio(node.params.aspectRatio, 'higgsfield');
    const tier = parseImageResolutionTier(node.params.resolutionTier, 'higgsfield');
    const aspectRatio = aspect === 'auto' ? '1:1' : aspect;
    const dims = resolveImageDimensions(node.params, 'higgsfield');

    void ctx.reportNodeProgress?.(node.id, { message: 'Connecting to Higgsfield…' });

    const fetchBytes = ctx.fetchAssetBytes
      ? async (url: string) => new Uint8Array(await ctx.fetchAssetBytes!(url))
      : async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

    const hfPrepared = prepareHiggsfieldPrompt(rawPrompt, resolvedImageRefs);
    const hfPrompt = hfPrepared.prompt;

    const result = await higgsfieldGenerateImageFromUrls({
      model: parsed.model,
      prompt: hfPrompt,
      referenceElements: hfPrepared.referenceElements,
      aspectRatio,
      resolution: higgsfieldResolutionFlag(tier),
      imageUrls: imageUrls,
      fetchBytes,
      waitTimeoutMs: 600_000,
      onProgress: (message) => {
        void ctx.reportNodeProgress?.(node.id, { message });
      },
    });

    let url = result.url;
    if (ctx.persistRemoteAsset) {
      url = await ctx.persistRemoteAsset({
        nodeId: node.id,
        url: result.url,
        mime: 'image/png',
      });
    }

    const jobDims = result.job.params;
    return {
      image: { kind: 'asset', url, mime: 'image/png' },
      [GENERATION_EXECUTION_META_KEY]: {
        prompt: hfPrompt,
        width: jobDims?.width ?? dims.width,
        height: jobDims?.height ?? dims.height,
        model: parsed.model,
      },
    } as unknown as import('@templit/engine').NodeOutputs;
  }

  throw new Error(`Image provider "${parsed.provider}" is not supported yet`);
};
