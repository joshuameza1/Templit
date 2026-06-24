export const ATLAS_DRY_RUN_OUTPUT_KEY = '_atlasDryRun';

export type AtlasDryRunApi = 'chat' | 'generateImage' | 'generateVideo';

export interface AtlasDryRunPreview {
  dryRun: true;
  api: AtlasDryRunApi;
  method: 'POST';
  endpoint: string;
  model: string;
  body: Record<string, unknown>;
}

export function readAtlasDryRunPreview(
  output: Record<string, unknown> | null | undefined,
): AtlasDryRunPreview | null {
  const raw = output?.[ATLAS_DRY_RUN_OUTPUT_KEY];
  if (!raw || typeof raw !== 'object') return null;
  const preview = raw as AtlasDryRunPreview;
  if (preview.dryRun !== true || typeof preview.model !== 'string') return null;
  return preview;
}

export function formatAtlasDryRunNotice(preview: AtlasDryRunPreview): string {
  const lines = [
    '[Atlas dry run — request not sent]',
    `API: ${preview.api}`,
    `Endpoint: ${preview.endpoint}`,
    `Model: ${preview.model}`,
    '',
    'Request body:',
    JSON.stringify(preview.body, null, 2),
  ];
  return lines.join('\n');
}

export function buildAtlasDryRunOutput(
  preview: AtlasDryRunPreview,
  ports: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...ports,
    [ATLAS_DRY_RUN_OUTPUT_KEY]: preview,
  };
}
