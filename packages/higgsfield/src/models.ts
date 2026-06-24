import { runHiggsfieldCli } from './cli';
import type { HiggsfieldModelListEntry } from './types';

export async function listHiggsfieldImageModels(): Promise<HiggsfieldModelListEntry[]> {
  const { stdout } = await runHiggsfieldCli(['model', 'list', '--json'], { timeoutMs: 30_000 });
  const parsed = JSON.parse(stdout.trim()) as HiggsfieldModelListEntry[];
  return parsed.filter((m) => m.type === 'image');
}
