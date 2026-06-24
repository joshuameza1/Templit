'use client';

import { useMemo } from 'react';
import { parsePortType, portColor, type PortTypeId } from '@templit/schema';
import { portValueToString } from '@templit/engine';
import { assetPreviewProps } from '@/lib/assets/preview';
import {
  assetUrlsFromValue,
  listLineItemOutputs,
  nestedOutputPreviewText,
  pickHeroOutput,
  resolveNestedOutputs,
  type ResolvedNestedOutput,
} from '@/lib/flow/nestedWorkflowOutput';
import { SubworkflowIcon, UtilityMediaEmpty } from './UtilityMediaChrome';

function RunningOverlay({ message }: { message?: string }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/45 backdrop-blur-[2px]">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
      {message ? <p className="mt-3 max-w-[85%] text-center text-[11px] text-white/70">{message}</p> : null}
    </div>
  );
}

function HeroImage({ url, alt }: { url: string; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...assetPreviewProps(url)}
      alt={alt}
      className="absolute inset-0 h-full w-full object-contain"
      draggable={false}
    />
  );
}

function HeroVideo({ url }: { url: string }) {
  return (
    <video
      {...assetPreviewProps(url)}
      className="absolute inset-0 h-full w-full object-contain"
      controls
      playsInline
      preload="metadata"
    />
  );
}

function HeroAudio({ url }: { url: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 pb-16 pt-8">
      <audio {...assetPreviewProps(url)} className="w-full max-w-[240px]" controls preload="metadata" />
    </div>
  );
}

function HeroText({ text }: { text: string }) {
  return (
    <div className="absolute inset-0 overflow-y-auto px-4 pb-16 pt-4">
      <p className="templit-utility-media-content">{text}</p>
    </div>
  );
}

function HeroImageGrid({ urls, label }: { urls: string[]; label: string }) {
  if (urls.length === 1) return <HeroImage url={urls[0]!} alt={label} />;
  return (
    <div className="absolute inset-0 overflow-y-auto p-2 pb-16 pt-2">
      <div className="grid grid-cols-2 gap-1.5">
        {urls.map((url, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${url}-${i}`}
            {...assetPreviewProps(url)}
            alt={`${label} ${i + 1}`}
            className="aspect-square w-full rounded-md object-cover"
            draggable={false}
          />
        ))}
      </div>
    </div>
  );
}

function HeroPreview({ row }: { row: ResolvedNestedOutput }) {
  const { base, isArray } = parsePortType(row.type);
  const urls = assetUrlsFromValue(row.value);

  if ((base === 'image' || base === 'video' || base === 'audio') && urls.length > 0) {
    if (base === 'image') return <HeroImageGrid urls={urls} label={row.label} />;
    if (base === 'video') return <HeroVideo url={urls[0]!} />;
    return <HeroAudio url={urls[0]!} />;
  }

  if (isArray && base === 'image' && urls.length > 0) {
    return <HeroImageGrid urls={urls} label={row.label} />;
  }

  const text = nestedOutputPreviewText(row.value, row.type) || portValueToString(row.value as never);
  if (text) return <HeroText text={text} />;

  return (
    <div className="absolute inset-0 flex items-center justify-center px-6 pb-16 pt-8">
      <p className="text-center text-[12px] text-white/35">No preview for this output</p>
    </div>
  );
}

function OutputThumb({ value, type }: { value: unknown; type: PortTypeId }) {
  const { base } = parsePortType(type);
  const urls = assetUrlsFromValue(value);
  if ((base === 'image' || base === 'video') && urls[0]) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        {...assetPreviewProps(urls[0])}
        alt=""
        className="h-8 w-8 shrink-0 rounded object-cover ring-1 ring-white/10"
        draggable={false}
      />
    );
  }
  return null;
}

function OutputPreviewRow({ row }: { row: ResolvedNestedOutput }) {
  const color = portColor(row.type);
  const preview = nestedOutputPreviewText(row.value, row.type);

  return (
    <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5">
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-white/85">{row.label}</span>
      <OutputThumb value={row.value} type={row.type} />
      <span className="max-w-[42%] shrink-0 truncate text-right text-[10px] text-white/45">{preview}</span>
    </div>
  );
}

export interface NestedWorkflowOutputBodyProps {
  workflowName: string;
  ifaceOutputs: readonly { name: string; type: PortTypeId }[];
  output: Record<string, unknown> | undefined;
  isRunning?: boolean;
  progressMessage?: string;
}

export function NestedWorkflowOutputBody({
  workflowName,
  ifaceOutputs,
  output,
  isRunning = false,
  progressMessage,
}: NestedWorkflowOutputBodyProps) {
  const resolved = useMemo(
    () =>
      resolveNestedOutputs(
        ifaceOutputs.map((p) => ({ name: p.name, type: p.type, required: true })),
        output,
      ),
    [ifaceOutputs, output],
  );
  const hero = useMemo(() => pickHeroOutput(resolved), [resolved]);
  const lineItems = useMemo(() => listLineItemOutputs(resolved, hero), [resolved, hero]);

  if (!hero && !isRunning) {
    return (
      <UtilityMediaEmpty icon={<SubworkflowIcon className="h-10 w-10 text-white/15" />}>
        {workflowName}
      </UtilityMediaEmpty>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="relative min-h-0 flex-1">
        {hero ? <HeroPreview row={hero} /> : null}
        {isRunning ? <RunningOverlay message={progressMessage} /> : null}
      </div>
      {lineItems.length > 0 ? (
        <div className="shrink-0 border-t border-white/10 bg-black/55 backdrop-blur-sm">
          {lineItems.map((row) => (
            <OutputPreviewRow key={row.portId} row={row} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
