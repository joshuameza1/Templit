'use client';

import type { ReactNode } from 'react';
import { NodeType } from '@templit/schema';
import { nodeCardWidth } from '@/lib/flow/nodeLayout';
import { NodeDisplayNameEditor } from './NodeDisplayNameEditor';

export const UTILITY_MEDIA_WIDTH = nodeCardWidth(NodeType.Text);

export const STANDARD_MEDIA_PROPS = {
  layout: 'media' as const,
  width: UTILITY_MEDIA_WIDTH,
  fillAspectRatio: 1,
};

export function UtilityMediaTitle({
  nodeId,
  icon,
  label,
}: {
  nodeId?: string;
  icon: ReactNode;
  label: string;
}) {
  if (nodeId) {
    return <NodeDisplayNameEditor nodeId={nodeId} icon={icon} />;
  }
  return (
    <span className="nodrag inline-flex min-w-0 max-w-full items-center gap-1.5">
      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:block">
        {icon}
      </span>
      <span className="truncate text-[12px] font-medium text-ink-dim">{label}</span>
    </span>
  );
}

export function UtilityMediaBody({ children }: { children: ReactNode }) {
  return <div className="templit-utility-media-body nodrag nowheel">{children}</div>;
}

export function UtilityMediaEmpty({
  children,
  icon,
}: {
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="templit-utility-media-empty">
      {icon}
      <p>{children}</p>
    </div>
  );
}

export function UtilityMediaToolbar({ children }: { children: ReactNode }) {
  return <div className="nodrag flex w-full min-w-0 flex-wrap items-center gap-1.5">{children}</div>;
}

export const MEDIA_FIELD_CLASS =
  'nodrag h-6 min-w-0 rounded-full border border-white/25 bg-black/40 px-2.5 text-[11px] text-white/90 placeholder:text-white/40 focus:border-white/40 focus:outline-none';

export const MEDIA_PILL_BTN_CLASS =
  'nodrag shrink-0 rounded-full border border-white/25 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40';

export function AssistantIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path
        d="M3.5 4.5h9M3.5 8h5.5M3.5 11.5h7"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="11.5" r="1.5" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

export function CombineTextIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3 5h4M9 5h4M3 8h10M3 11h6M11 11h2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function SplitTextIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3 5h10M3 8h6M9 8l2.5 3M9 8l2.5-3M3 11h10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MakeArrayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M4.5 4v8M11.5 4v8M6 6.5h4M6 9.5h4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function SplitArrayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M8 3.5v9M8 8H3.5M8 8h4.5M3.5 6l2 2-2 2M12.5 6l-2 2 2 2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RouterIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3.5 8h3M9.5 5v6M12.5 8h-3M9.5 5l3 3M9.5 11l3-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WorkflowInputIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3.5 8h5M11.5 6v4M8.5 8l3-2v4l-3-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WorkflowOutputIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M11.5 8h-5M4.5 6v4M7.5 8l-3-2v4l3-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SubworkflowIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <rect x="5" y="6" width="6.5" height="4" rx="0.8" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

export function TextIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden>
      <path d="M3.5 4h9M3.5 8h6.5M3.5 12h8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
