'use client';

import { readAtlasDryRunPreview } from '@templit/schema';

interface AtlasDryRunPreviewPanelProps {
  output: Record<string, unknown> | undefined;
  className?: string;
}

export function AtlasDryRunPreviewPanel({ output, className = '' }: AtlasDryRunPreviewPanelProps) {
  const preview = readAtlasDryRunPreview(output);
  if (!preview) return null;

  return (
    <div
      className={`absolute inset-0 z-10 flex flex-col overflow-hidden bg-[#0d0d10]/95 p-4 ${className}`}
    >
      <div className="mb-2 shrink-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/90">
          Atlas dry run
        </p>
        <p className="mt-1 text-[11px] text-white/45">Request was not sent to Atlas Cloud.</p>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto text-[11px]">
        <div>
          <span className="text-white/40">Model </span>
          <span className="font-mono text-white/85 break-all">{preview.model}</span>
        </div>
        <div>
          <span className="text-white/40">Endpoint </span>
          <span className="font-mono text-white/70 break-all">{preview.endpoint}</span>
        </div>
        <pre className="whitespace-pre-wrap break-all rounded-lg border border-white/10 bg-black/40 p-3 font-mono text-[10px] leading-relaxed text-white/80">
          {JSON.stringify(preview.body, null, 2)}
        </pre>
      </div>
    </div>
  );
}
