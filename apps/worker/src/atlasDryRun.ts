import {
  ATLAS_CHAT_BASE,
  ATLAS_MEDIA_BASE,
} from '@templit/atlascloud';
import type { NodeOutputs } from '@templit/engine';
import {
  buildAtlasDryRunOutput,
  formatAtlasDryRunNotice,
  type AtlasDryRunApi,
  type AtlasDryRunPreview,
} from '@templit/schema';

const ENDPOINTS: Record<AtlasDryRunApi, string> = {
  chat: `${ATLAS_CHAT_BASE}/chat/completions`,
  generateImage: `${ATLAS_MEDIA_BASE}/model/generateImage`,
  generateVideo: `${ATLAS_MEDIA_BASE}/model/generateVideo`,
};

export function atlasDryRunPreview(
  api: AtlasDryRunApi,
  model: string,
  body: Record<string, unknown>,
): AtlasDryRunPreview {
  return {
    dryRun: true,
    api,
    method: 'POST',
    endpoint: ENDPOINTS[api],
    model,
    body,
  };
}

export function atlasDryRunAssistantOutput(preview: AtlasDryRunPreview): NodeOutputs {
  return buildAtlasDryRunOutput(preview, {
    text: formatAtlasDryRunNotice(preview),
  }) as NodeOutputs;
}

export function atlasDryRunMediaOutput(preview: AtlasDryRunPreview): NodeOutputs {
  return buildAtlasDryRunOutput(preview) as NodeOutputs;
}
