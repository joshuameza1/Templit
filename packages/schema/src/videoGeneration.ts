import type { ModelSourceFilter } from './models';
import { allowedDurationSecondsForFamily } from './atlasRouting';

export type VideoAspectRatio = 'auto' | '16:9' | '9:16' | '1:1' | '4:3' | '3:4' | '21:9' | 'adaptive';

export type VideoResolutionTier = '480p' | '720p' | '1080p';

export const SEEDANCE_RATIO_OPTIONS: ReadonlyArray<{ value: VideoAspectRatio; label: string }> = [
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '21:9', label: '21:9' },
  { value: 'adaptive', label: 'Adaptive' },
];

export const KLING_ASPECT_OPTIONS: ReadonlyArray<{ value: VideoAspectRatio; label: string }> = [
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
];

export const SEEDANCE_RESOLUTION_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '480p', label: '480p' },
  { value: '720p', label: '720p' },
  { value: '1080p', label: '1080p' },
];

export const KLING_RESOLUTION_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '720P', label: '720p' },
  { value: '1080P', label: '1080p' },
];

/** Atlas Seedance endpoints accept 4–15s (or -1 auto). */
export const SEEDANCE_DURATION_SECONDS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;

/** Atlas Kling v3 endpoints accept 3–15s. */
export const KLING_DURATION_SECONDS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;

function durationOptionsFromSeconds(seconds: readonly number[]) {
  return seconds.map((value) => ({ value: String(value), label: `${value}s` }));
}

export function parseVideoAspectRatio(raw: unknown, _source: ModelSourceFilter): VideoAspectRatio {
  const allowed = new Set<string>([
    'auto',
    '16:9',
    '9:16',
    '1:1',
    '4:3',
    '3:4',
    '21:9',
    'adaptive',
  ]);
  if (typeof raw === 'string' && allowed.has(raw)) {
    return raw as VideoAspectRatio;
  }
  return '16:9';
}

export function parseVideoResolution(raw: unknown, familyKey: string): string {
  if (typeof raw === 'string' && raw.length > 0) return raw;
  return familyKey.startsWith('kwaivgi/kling') ? '1080P' : '720p';
}

function allowedDurationSeconds(familyKey?: string): readonly number[] {
  if (familyKey) return allowedDurationSecondsForFamily(familyKey);
  return [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
}

/** Snap API duration to the nearest value accepted by the model family. */
export function readVideoDurationSeconds(
  params: Record<string, unknown>,
  familyKey?: string,
): number {
  const raw = params.duration ?? params.length;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 5;

  const sec = Math.trunc(n);
  const allowed = allowedDurationSeconds(familyKey);
  if (allowed.includes(sec as (typeof allowed)[number])) return sec;

  return allowed.reduce((best, value) =>
    Math.abs(value - sec) < Math.abs(best - sec) ? value : best,
  );
}

export function aspectOptionsForVideoFamily(familyKey: string, _source: ModelSourceFilter) {
  if (familyKey.startsWith('kwaivgi/kling')) return KLING_ASPECT_OPTIONS;
  return SEEDANCE_RATIO_OPTIONS;
}

export function resolutionOptionsForVideoFamily(familyKey: string, _source: ModelSourceFilter) {
  if (familyKey.startsWith('kwaivgi/kling')) return KLING_RESOLUTION_OPTIONS;
  return SEEDANCE_RESOLUTION_OPTIONS;
}

export function durationOptionsForVideoFamily(familyKey: string, _source: ModelSourceFilter) {
  if (familyKey.startsWith('kwaivgi/kling')) {
    return durationOptionsFromSeconds(KLING_DURATION_SECONDS);
  }
  return durationOptionsFromSeconds(SEEDANCE_DURATION_SECONDS);
}

/** @deprecated Use durationOptionsForVideoFamily */
export function durationOptionsForVideoSource(source: ModelSourceFilter) {
  return durationOptionsForVideoFamily('bytedance/seedance-2.0', source);
}

export function aspectShortLabelForVideo(value: VideoAspectRatio): string {
  if (value === 'auto') return 'Auto';
  if (value === 'adaptive') return 'Adaptive';
  return value;
}

export function durationShortLabel(
  params: Record<string, unknown>,
  _source: ModelSourceFilter,
  familyKey = 'bytedance/seedance-2.0',
): string {
  const sec = readVideoDurationSeconds(params, familyKey);
  return (
    durationOptionsForVideoFamily(familyKey, 'api').find((o) => o.value === String(sec))?.label ??
    `${sec}s`
  );
}
