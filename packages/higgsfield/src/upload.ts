import { HiggsfieldCliError, runHiggsfieldCli } from './cli';
import type { HiggsfieldImageMediaInput } from './types';

export interface HiggsfieldUploadedMedia {
  id: string;
  url: string;
  type: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseUploadResponse(stdout: string): HiggsfieldUploadedMedia {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new HiggsfieldCliError('Higgsfield upload returned invalid JSON');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new HiggsfieldCliError('Higgsfield upload returned an empty response');
  }

  const record = parsed as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id : '';
  const url = typeof record.url === 'string' ? record.url : '';
  const type = typeof record.type === 'string' ? record.type : 'image';

  if (!id || !url) {
    throw new HiggsfieldCliError('Higgsfield upload returned no media id or url');
  }

  return { id, url, type };
}

export function higgsfieldImageMediaFromUpload(
  upload: HiggsfieldUploadedMedia,
): HiggsfieldImageMediaInput {
  return {
    role: 'image',
    data: {
      id: upload.id,
      type: 'media_input',
      url: upload.url,
    },
  };
}

export async function higgsfieldUploadImage(filePath: string): Promise<HiggsfieldUploadedMedia> {
  const { stdout } = await runHiggsfieldCli(['upload', 'create', filePath, '--json'], {
    timeoutMs: 120_000,
  });
  return parseUploadResponse(stdout);
}

export function higgsfieldLooksLikeUploadId(value: string): boolean {
  return UUID_RE.test(value.trim());
}

export async function higgsfieldResolveImageMediasForApi(
  imageInputs: string[],
  onProgress?: (message: string) => void,
): Promise<HiggsfieldImageMediaInput[]> {
  const medias: HiggsfieldImageMediaInput[] = [];

  for (let i = 0; i < imageInputs.length; i++) {
    const input = imageInputs[i]!.trim();
    if (!input) continue;

    if (higgsfieldLooksLikeUploadId(input)) {
      throw new HiggsfieldCliError(
        'Higgsfield API requires uploaded media URLs — pass a local file path or re-upload the reference image',
      );
    }

    onProgress?.(
      `Uploading reference image ${i + 1}/${imageInputs.length} to Higgsfield…`,
    );
    const upload = await higgsfieldUploadImage(input);
    medias.push(higgsfieldImageMediaFromUpload(upload));
  }

  return medias;
}
