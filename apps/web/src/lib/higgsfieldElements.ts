import type { HiggsfieldElementRecord } from '@templit/schema';
import { extractHiggsfieldElementMentions } from '@templit/schema';

const STORAGE_KEY = 'templit-hf-elements-v2';

export type CachedHfElement = HiggsfieldElementRecord;

function readAll(): CachedHfElement[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CachedHfElement =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as CachedHfElement).id === 'string' &&
          typeof (item as CachedHfElement).label === 'string',
      )
      .slice(0, 80);
  } catch {
    return [];
  }
}

function writeAll(items: CachedHfElement[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 80)));
  } catch {
    // ignore quota errors
  }
}

export function loadCachedHfElements(): CachedHfElement[] {
  return readAll();
}

export function mergeHfElements(
  ...lists: ReadonlyArray<ReadonlyArray<CachedHfElement>>
): CachedHfElement[] {
  const byId = new Map<string, CachedHfElement>();
  for (const list of lists) {
    for (const item of list) {
      const key = item.id.toLowerCase();
      const prev = byId.get(key);
      byId.set(key, { ...prev, ...item, id: item.id, label: item.label });
    }
  }
  return [...byId.values()];
}

export function rememberHfElements(elements: Iterable<CachedHfElement>): CachedHfElement[] {
  const merged = mergeHfElements(readAll(), [...elements]);
  writeAll(merged);
  return merged;
}

export function rememberHfElement(element: CachedHfElement): CachedHfElement[] {
  return rememberHfElements([element]);
}

export function rememberHfElementsFromPrompt(prompt: string): CachedHfElement[] {
  const mentions = extractHiggsfieldElementMentions(prompt);
  if (mentions.length === 0) return readAll();
  return rememberHfElements(mentions);
}
