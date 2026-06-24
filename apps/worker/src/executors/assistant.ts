import { atlasChatCompletion } from '@templit/atlascloud';
import { defaultAssistantModelRef, parseModelRef, ProviderId } from '@templit/schema';
import type { AssetValue, NodeExecutor, PortValue } from '@templit/engine';
import { atlasDryRunAssistantOutput, atlasDryRunPreview } from '../atlasDryRun';

function asAssetUrl(value: PortValue | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && !Array.isArray(value) && (value as AssetValue).kind === 'asset') {
    return (value as AssetValue).url;
  }
  return null;
}

function imageUrlsFromInputs(inputs: Record<string, PortValue | undefined>): string[] {
  const entries: { index: number; urls: string[] }[] = [];
  for (const [key, value] of Object.entries(inputs)) {
    if (!key.startsWith('image_')) continue;
    const index = Number(key.split('_')[1]) || 0;
    const urls: string[] = [];
    if (Array.isArray(value)) {
      for (const item of value) {
        const url = asAssetUrl(item);
        if (url) urls.push(url);
      }
    } else {
      const url = asAssetUrl(value);
      if (url) urls.push(url);
    }
    if (urls.length > 0) entries.push({ index, urls });
  }
  entries.sort((a, b) => a.index - b.index);
  return entries.flatMap((e) => e.urls);
}

/**
 * Assistant node — Atlas Cloud LLM (API).
 * Inputs: prompt (string, required), system (string), image_1..N (image).
 * Output: text (string).
 */
export const assistantExecutor: NodeExecutor = async ({ node, inputs, ctx }) => {
  const rawModel =
    typeof node.params.model === 'string' && node.params.model.length > 0
      ? node.params.model
      : defaultAssistantModelRef();
  const parsed = parseModelRef(rawModel);
  const prompt = typeof inputs.prompt === 'string' ? inputs.prompt : '';
  if (!prompt) throw new Error('Assistant prompt is empty');

  const system = typeof inputs.system === 'string' && inputs.system.length > 0 ? inputs.system : undefined;

  if (!parsed || parsed.provider !== ProviderId.AtlasCloud) {
    throw new Error(
      'Assistant API models use Atlas Cloud — re-select a model from the dropdown (Settings → Atlas Cloud API key)',
    );
  }

  const imageUrls = imageUrlsFromInputs(inputs);
  const messagesBody: Record<string, unknown> = {
    model: parsed.model,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      imageUrls.length > 0
        ? {
            role: 'user',
            content: [
              ...imageUrls.map((url) => ({ type: 'image_url', image_url: { url } })),
              { type: 'text', text: prompt },
            ],
          }
        : { role: 'user', content: prompt },
    ],
  };

  if (ctx.atlasDryRun) {
    void ctx.reportNodeProgress?.(node.id, { message: 'Atlas dry run — request not sent' });
    return atlasDryRunAssistantOutput(
      atlasDryRunPreview('chat', parsed.model, messagesBody),
    );
  }

  const apiKey = await ctx.getCredential(ProviderId.AtlasCloud);
  if (!apiKey) {
    throw new Error('No Atlas Cloud API key configured for this workspace (Settings → Atlas Cloud)');
  }

  const text = await atlasChatCompletion(apiKey, {
    model: parsed.model,
    prompt,
    systemPrompt: system,
    imageUrls: imageUrlsFromInputs(inputs),
  });

  return { text };
};
