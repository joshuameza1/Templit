import { HiggsfieldCliError, runHiggsfieldCli } from './cli';

/**
 * Hit a lightweight authenticated endpoint so the CLI refreshes expired access tokens
 * in credentials.json before we read `auth token` for direct API calls.
 */
export async function primeHiggsfieldSession(): Promise<void> {
  await runHiggsfieldCli(['account', 'status', '--json'], { timeoutMs: 20_000 });
}

export async function readHiggsfieldAccessToken(): Promise<string> {
  try {
    await primeHiggsfieldSession();
  } catch (err) {
    throw err instanceof HiggsfieldCliError
      ? err
      : new HiggsfieldCliError(
          err instanceof Error ? err.message : 'Higgsfield session check failed',
        );
  }

  const { stdout } = await runHiggsfieldCli(['auth', 'token'], { timeoutMs: 15_000 });
  const token = stdout.trim();
  if (!token) {
    throw new HiggsfieldCliError('Higgsfield not authenticated — run: higgsfield auth login');
  }
  return token;
}

export function higgsfieldAuthErrorMessage(status: number, body: string): string {
  if (status === 401 || body.includes('Invalid or expired token')) {
    return 'Higgsfield session expired — on the worker machine run: higgsfield auth login';
  }
  return `Higgsfield API failed (${status}): ${body.slice(0, 400)}`;
}
