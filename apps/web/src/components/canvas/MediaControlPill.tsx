'use client';

export type AspectIconRatio =
  | 'auto'
  | '1:1'
  | '16:9'
  | '9:16'
  | '4:3'
  | '3:4'
  | '3:2'
  | '2:3'
  | '4:5'
  | '5:4'
  | '21:9';

export const MEDIA_CONTROL_HEIGHT = 'h-6';

/** Frosted circular overlay control — matches image/video asset nodes. */
export const MEDIA_OVERLAY_ICON_BTN =
  'nodrag flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/30 bg-black/35 text-white/70 backdrop-blur-sm hover:bg-white/10 hover:text-white';

export const MEDIA_OVERLAY_NAV_BTN =
  'nodrag flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border border-white/30 bg-black/35 px-1 text-xs text-white/80 backdrop-blur-sm hover:bg-white/10 hover:text-white disabled:opacity-30';

export const MEDIA_OVERLAY_COUNTER =
  'flex h-6 min-w-[2.75rem] shrink-0 items-center justify-center rounded-full border border-white/30 bg-black/35 px-2 text-[11px] tabular-nums leading-none text-white/90 backdrop-blur-sm';

export const MEDIA_OVERLAY_ROW = 'nodrag pointer-events-auto flex items-center gap-1';

function ChevronDown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden>
      <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function aspectRect(ratio: AspectIconRatio): {
  x: number;
  y: number;
  w: number;
  h: number;
  dashed?: boolean;
} {
  const max = 11;
  if (ratio === 'auto') {
    return { x: 2.5, y: 2.5, w: 11, h: 11, dashed: true };
  }

  const pairs: Record<Exclude<AspectIconRatio, 'auto'>, [number, number]> = {
    '1:1': [1, 1],
    '16:9': [16, 9],
    '9:16': [9, 16],
    '4:3': [4, 3],
    '3:4': [3, 4],
    '3:2': [3, 2],
    '2:3': [2, 3],
    '4:5': [4, 5],
    '5:4': [5, 4],
    '21:9': [21, 9],
  };
  const [rw, rh] = pairs[ratio];
  const scale = max / Math.max(rw, rh);
  const w = rw * scale;
  const h = rh * scale;
  return { x: (16 - w) / 2, y: (16 - h) / 2, w, h };
}

export function AspectShapeIcon({
  ratio,
  className = 'h-3 w-3',
}: {
  ratio: AspectIconRatio;
  className?: string;
}) {
  const { x, y, w, h, dashed } = aspectRect(ratio);
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="1"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeDasharray={dashed ? '2.2 1.6' : undefined}
      />
    </svg>
  );
}

interface MediaControlPillProps {
  icon?: React.ReactNode;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function MediaControlPill({
  icon,
  label,
  value,
  onChange,
  disabled,
  children,
  className = '',
}: MediaControlPillProps) {
  return (
    <div
      className={`relative inline-flex ${MEDIA_CONTROL_HEIGHT} max-w-[6.75rem] shrink-0 items-center gap-1 rounded-full border border-white/30 bg-transparent pr-1.5 text-[10px] font-medium leading-none text-white/90 backdrop-blur-[2px] ${
        icon ? 'pl-1.5' : 'pl-2'
      } ${className}`}
    >
      {icon && <span className="shrink-0 text-white/80">{icon}</span>}
      <span className="min-w-0 truncate">{label}</span>
      <ChevronDown className="h-2.5 w-2.5 shrink-0 text-white/40" />
      <select
        className="nodrag absolute inset-0 cursor-pointer rounded-full opacity-0 disabled:cursor-not-allowed"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      >
        {children}
      </select>
    </div>
  );
}
