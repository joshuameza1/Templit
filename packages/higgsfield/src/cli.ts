import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function higgsfieldBin(): string {
  return process.env.HIGGSFIELD_CLI_PATH?.trim() || 'higgsfield';
}

export class HiggsfieldCliError extends Error {
  constructor(
    message: string,
    readonly exitCode?: number,
    readonly stderr?: string,
  ) {
    super(message);
    this.name = 'HiggsfieldCliError';
  }
}

export async function runHiggsfieldCli(
  args: string[],
  opts?: { timeoutMs?: number },
): Promise<{ stdout: string; stderr: string }> {
  const bin = higgsfieldBin();
  const timeoutMs = opts?.timeoutMs ?? 120_000;
  try {
    const result = await execFileAsync(bin, ['--no-color', ...args], {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      env: process.env,
    });
    return { stdout: String(result.stdout ?? ''), stderr: String(result.stderr ?? '') };
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { code?: number | string; stderr?: string; stdout?: string };
    if (e.code === 'ENOENT') {
      throw new HiggsfieldCliError(
        'Higgsfield CLI not found — install with: npm install -g @higgsfield/cli',
      );
    }
    const stderr = String(e.stderr ?? '').trim();
    const stdout = String(e.stdout ?? '').trim();
    const detail = stderr || stdout || e.message;
    throw new HiggsfieldCliError(
      detail.includes('Not authenticated') || detail.includes('Session expired')
        ? 'Higgsfield not authenticated — run: higgsfield auth login'
        : `Higgsfield CLI failed: ${detail.slice(0, 400)}`,
      typeof e.code === 'number' ? e.code : undefined,
      stderr,
    );
  }
}

export async function probeHiggsfieldAuth(): Promise<{ ok: boolean; error?: string }> {
  try {
    await runHiggsfieldCli(['account', 'status', '--json'], { timeoutMs: 20_000 });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
