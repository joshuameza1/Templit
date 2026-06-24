export const ATLAS_CHAT_BASE = 'https://api.atlascloud.ai/v1';
export const ATLAS_MEDIA_BASE = 'https://api.atlascloud.ai/api/v1';

export interface AtlasProgressUpdate {
  message: string;
  status?: string;
}

type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

interface PredictionEnvelope {
  data?: {
    id?: string;
    status?: string;
    outputs?: string[];
    error?: string;
  };
  id?: string;
  status?: string;
  outputs?: string[];
  error?: string;
}

function predictionId(body: PredictionEnvelope): string {
  const id = body.data?.id ?? body.id;
  if (!id) throw new Error('Atlas Cloud did not return a prediction id');
  return id;
}

function predictionStatus(body: PredictionEnvelope): string {
  return (body.data?.status ?? body.status ?? 'unknown').toLowerCase();
}

function predictionOutput(body: PredictionEnvelope): string {
  const outputs = body.data?.outputs ?? body.outputs;
  const first = outputs?.[0];
  if (!first) throw new Error('Atlas Cloud returned no output URL');
  if (typeof first === 'string') return first;
  if (typeof first === 'object' && first !== null) {
    const obj = first as Record<string, unknown>;
    if (typeof obj.url === 'string' && obj.url) return obj.url;
    if (typeof obj.uri === 'string' && obj.uri) return obj.uri;
  }
  throw new Error('Atlas Cloud returned no output URL');
}

function predictionError(body: PredictionEnvelope): string | undefined {
  return body.data?.error ?? body.error;
}

async function atlasFetch<T>(url: string, apiKey: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Atlas Cloud ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForAtlasPrediction(
  apiKey: string,
  predictionIdValue: string,
  opts?: {
    pollMs?: number;
    timeoutMs?: number;
    onProgress?: (update: AtlasProgressUpdate) => void;
  },
): Promise<string> {
  const pollMs = opts?.pollMs ?? 2000;
  const timeoutMs = opts?.timeoutMs ?? 600_000;
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const body = await atlasFetch<PredictionEnvelope>(
      `${ATLAS_MEDIA_BASE}/model/prediction/${predictionIdValue}`,
      apiKey,
      { signal: AbortSignal.timeout(30_000) },
    );
    const status = predictionStatus(body);
    opts?.onProgress?.({ message: `Atlas Cloud: ${status}…`, status });

    if (status === 'completed' || status === 'succeeded') {
      return predictionOutput(body);
    }
    if (status === 'failed' || status === 'error') {
      throw new Error(`Atlas Cloud generation failed: ${predictionError(body) ?? status}`);
    }

    await sleep(pollMs);
  }

  throw new Error('Atlas Cloud generation timed out');
}

export async function atlasChatCompletion(
  apiKey: string,
  opts: {
    model: string;
    prompt: string;
    systemPrompt?: string;
    imageUrls?: string[];
  },
): Promise<string> {
  const messages: ChatMessage[] = [];
  if (opts.systemPrompt) {
    messages.push({ role: 'system', content: opts.systemPrompt });
  }

  const imageUrls = opts.imageUrls?.filter(Boolean) ?? [];
  if (imageUrls.length === 0) {
    messages.push({ role: 'user', content: opts.prompt });
  } else {
    const parts: ChatContentPart[] = imageUrls.map((url) => ({
      type: 'image_url',
      image_url: { url },
    }));
    parts.push({ type: 'text', text: opts.prompt });
    messages.push({ role: 'user', content: parts });
  }

  const data = await atlasFetch<{
    choices?: Array<{ message?: { content?: string | null } }>;
  }>(`${ATLAS_CHAT_BASE}/chat/completions`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: opts.model,
      messages,
    }),
    signal: AbortSignal.timeout(120_000),
  });

  const content = data.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) throw new Error('Atlas Cloud returned no text');
  return text;
}

export async function atlasGenerateImage(
  apiKey: string,
  opts: {
    model: string;
    prompt: string;
    size?: string;
    aspect_ratio?: string;
    resolution?: string;
    images?: string[];
    onProgress?: (update: AtlasProgressUpdate) => void;
  },
): Promise<{ url: string }> {
  const body: Record<string, unknown> = {
    model: opts.model,
    prompt: opts.prompt,
  };
  if (opts.size) body.size = opts.size;
  if (opts.aspect_ratio) body.aspect_ratio = opts.aspect_ratio;
  if (opts.resolution) body.resolution = opts.resolution;
  if (opts.images && opts.images.length > 0) {
    body.images = opts.images;
    body.image = opts.images[0];
    body.image_url = opts.images[0];
    if (opts.images.length > 1) body.images_list = opts.images;
  }

  opts.onProgress?.({ message: 'Submitting image job to Atlas Cloud…' });

  const queued = await atlasFetch<PredictionEnvelope>(
    `${ATLAS_MEDIA_BASE}/model/generateImage`,
    apiKey,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    },
  );

  const id = predictionId(queued);
  const url = await waitForAtlasPrediction(apiKey, id, {
    pollMs: 2000,
    timeoutMs: 300_000,
    onProgress: opts.onProgress,
  });
  return { url };
}

export async function atlasGenerateVideo(
  apiKey: string,
  opts: {
    model: string;
    prompt: string;
    duration?: number;
    aspect_ratio?: string;
    ratio?: string;
    resolution?: string;
    image?: string;
    last_image?: string;
    end_image?: string;
    reference_images?: string[];
    reference_videos?: string[];
    reference_audios?: string[];
    elements?: Array<{
      element_name: string;
      reference_type: 'image_refer' | 'video_refer';
      frontal_image?: string;
      refer_images?: string[];
      refer_videos?: string[];
    }>;
    generate_audio?: boolean;
    sound?: boolean;
    onProgress?: (update: AtlasProgressUpdate) => void;
  },
): Promise<{ url: string }> {
  opts.onProgress?.({ message: 'Submitting video job to Atlas Cloud…' });

  const body: Record<string, unknown> = {
    model: opts.model,
    prompt: opts.prompt,
  };
  if (opts.duration !== undefined) body.duration = opts.duration;
  if (opts.aspect_ratio) body.aspect_ratio = opts.aspect_ratio;
  if (opts.ratio) body.ratio = opts.ratio;
  if (opts.resolution) body.resolution = opts.resolution;
  if (opts.image) body.image = opts.image;
  if (opts.last_image) body.last_image = opts.last_image;
  if (opts.end_image) body.end_image = opts.end_image;
  if (opts.reference_images?.length) body.reference_images = opts.reference_images;
  if (opts.reference_videos?.length) body.reference_videos = opts.reference_videos;
  if (opts.reference_audios?.length) body.reference_audios = opts.reference_audios;
  if (opts.elements?.length) body.elements = opts.elements;
  if (opts.generate_audio !== undefined) body.generate_audio = opts.generate_audio;
  if (opts.sound !== undefined) body.sound = opts.sound;

  const queued = await atlasFetch<PredictionEnvelope>(
    `${ATLAS_MEDIA_BASE}/model/generateVideo`,
    apiKey,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    },
  );

  const id = predictionId(queued);
  const url = await waitForAtlasPrediction(apiKey, id, {
    pollMs: 5000,
    timeoutMs: 900_000,
    onProgress: opts.onProgress,
  });
  return { url };
}

export async function probeAtlasCloud(apiKey: string): Promise<{ ok: boolean; error?: string }> {
  if (!apiKey.trim()) return { ok: false, error: 'API key is empty' };
  try {
    await atlasFetch<{ choices?: unknown[] }>(`${ATLAS_CHAT_BASE}/chat/completions`, apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek-v3',
        messages: [{ role: 'user', content: 'Reply with exactly: ok' }],
        max_tokens: 8,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
