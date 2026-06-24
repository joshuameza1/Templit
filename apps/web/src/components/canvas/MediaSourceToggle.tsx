'use client';

import type { ModelSourceFilter } from '@templit/schema';
import { MEDIA_CONTROL_HEIGHT } from './MediaControlPill';

interface MediaSourceToggleProps {
  value: ModelSourceFilter;
  onChange: (value: ModelSourceFilter) => void;
  apiDisabled?: boolean;
  higgsfieldDisabled?: boolean;
  /** When set, only these sources appear in the cycle (default: api + higgsfield). */
  sources?: ModelSourceFilter[];
}

function CloudIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M11.5 6.25a2.75 2.75 0 0 0-5.33-.9A2.25 2.25 0 0 0 4.5 9.75h.25A2.5 2.5 0 0 0 7.25 12.5h4.5a2.25 2.25 0 0 0 0-4.5c-.17 0-.34-.01-.5-.04a2.75 2.75 0 0 0-.75-1.71z" />
    </svg>
  );
}

function SparkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 1.2 9.4 5.8 14 7.2 9.4 8.6 8 13.2 6.6 8.6 2 7.2 6.6 5.8 8 1.2z" />
    </svg>
  );
}

const SOURCE_ORDER: ModelSourceFilter[] = ['api', 'higgsfield'];

const SOURCE_LABEL: Record<ModelSourceFilter, string> = {
  api: 'API',
  higgsfield: 'HF',
};

function nextSource(
  current: ModelSourceFilter,
  order: ModelSourceFilter[],
  disabled: Partial<Record<ModelSourceFilter, boolean>>,
): ModelSourceFilter {
  const idx = order.indexOf(current);
  for (let step = 1; step <= order.length; step++) {
    const candidate = order[(idx + step) % order.length]!;
    if (!disabled[candidate]) return candidate;
  }
  return current;
}

export function MediaSourceToggle({
  value,
  onChange,
  apiDisabled,
  higgsfieldDisabled,
  sources = SOURCE_ORDER,
}: MediaSourceToggleProps) {
  const disabled: Partial<Record<ModelSourceFilter, boolean>> = {
    api: apiDisabled,
    higgsfield: higgsfieldDisabled,
  };
  const order = SOURCE_ORDER.filter((s) => sources.includes(s));
  const next = nextSource(value, order, disabled);
  const canCycle = order.some((s) => s !== value && !disabled[s]);

  const style =
    value === 'api'
      ? 'border-white/30 bg-black/20 text-white/85 hover:border-white/45 hover:bg-black/30'
      : 'border-violet-400/70 bg-violet-950/40 text-violet-200 hover:border-violet-300 hover:bg-violet-950/55';

  const aria =
    value === 'api'
      ? 'Using API models. Switch source.'
      : 'Using Higgsfield models. Switch source.';

  return (
    <button
      type="button"
      className={`nodrag inline-flex ${MEDIA_CONTROL_HEIGHT} shrink-0 items-center gap-1 rounded-full border px-2.5 text-[10px] font-semibold leading-none backdrop-blur-[2px] transition-[border-color,background-color,color] duration-200 ${style} ${!canCycle ? 'cursor-not-allowed opacity-40' : ''}`}
      disabled={!canCycle}
      onClick={() => onChange(next)}
      aria-label={aria}
      title={value === 'higgsfield' ? 'Higgsfield' : undefined}
    >
      {value === 'api' && (
        <>
          <CloudIcon className="h-3 w-3 shrink-0 opacity-80" />
          <span>{SOURCE_LABEL.api}</span>
        </>
      )}
      {value === 'higgsfield' && (
        <>
          <SparkIcon className="h-3 w-3 shrink-0 text-violet-200" />
          <span>{SOURCE_LABEL.higgsfield}</span>
        </>
      )}
    </button>
  );
}
