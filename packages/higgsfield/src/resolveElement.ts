import { higgsfieldApiBase, higgsfieldCreateJob } from './api';
import { higgsfieldAuthErrorMessage, readHiggsfieldAccessToken } from './auth';
import { HiggsfieldCliError } from './cli';

export interface ResolvedHiggsfieldElement {
  id: string;
  label: string;
  previewUrl?: string;
  category?: string;
}

/**
 * Resolve element metadata (name, preview image) from Higgsfield.
 * Submits a minimal probe job — HF enriches reference_elements immediately, but the job
 * will still run and consume credits (~1 image).
 */
export async function resolveHiggsfieldElement(
  id: string,
  label: string,
): Promise<ResolvedHiggsfieldElement> {
  const jobId = await higgsfieldCreateJob({
    jobSetType: 'nano_banana_flash',
    params: {
      prompt: `<<<${id}>>> reference`,
      aspect_ratio: '1:1',
      resolution: '1k',
      reference_elements: [
        {
          id,
          name: label,
          category: 'character',
          medias: [],
          description: null,
          ip_detected: false,
          video_medias: [],
        },
      ],
    },
  });

  const token = await readHiggsfieldAccessToken();
  const res = await fetch(`${higgsfieldApiBase()}/agents/jobs/${jobId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.text();
  if (!res.ok) {
    throw new HiggsfieldCliError(higgsfieldAuthErrorMessage(res.status, body), res.status, body);
  }

  let job: { params?: { reference_elements?: Array<Record<string, unknown>> } };
  try {
    job = JSON.parse(body) as typeof job;
  } catch {
    throw new HiggsfieldCliError('Higgsfield returned invalid job JSON while resolving element');
  }

  const ref = job.params?.reference_elements?.[0];
  const medias = Array.isArray(ref?.medias) ? ref.medias : [];
  const firstMedia = medias[0] as { url?: string } | undefined;
  const previewUrl = typeof firstMedia?.url === 'string' ? firstMedia.url : undefined;

  if (!ref && !previewUrl) {
    throw new HiggsfieldCliError(
      'Element not found — check the UUID and that higgsfield auth login uses the workspace that owns this element',
    );
  }

  return {
    id,
    label: typeof ref?.name === 'string' && ref.name.trim() ? ref.name : label,
    previewUrl,
    category: typeof ref?.category === 'string' ? ref.category : undefined,
  };
}
