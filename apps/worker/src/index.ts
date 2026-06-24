import 'dotenv/config';
import { getServiceClient } from './lib/supabase';
import { ensureRunAssetsBucket } from './lib/assets';
import { executeRun, type RunRow } from './executeRun';
import { recoverInterruptedRuns, reconcileStaleRuns } from './reconcileStaleRuns';

const POLL_INTERVAL_MS = 2000;
const RECONCILE_EVERY_LOOPS = 30;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const supabase = getServiceClient();
  try {
    await ensureRunAssetsBucket(supabase);
    console.log('Run assets storage bucket ready');
  } catch (err) {
    console.warn('Run assets bucket setup failed (will retry on upload):', err);
  }
  console.log('Templit worker started — waiting for runs…');
  await recoverInterruptedRuns(supabase);

  // Table-based queue: claim_next_run() flips one queued run to running
  // atomically (FOR UPDATE SKIP LOCKED), so multiple workers are safe.
  let loopCount = 0;
  for (;;) {
    try {
      if (loopCount++ % RECONCILE_EVERY_LOOPS === 0) {
        await reconcileStaleRuns(supabase);
      }

      const { data, error } = await supabase.rpc('claim_next_run');
      if (error) {
        console.error('claim_next_run failed:', error.message);
        await sleep(POLL_INTERVAL_MS * 2);
        continue;
      }

      const rows = (data ?? []) as RunRow[];
      if (rows.length === 0) {
        await sleep(POLL_INTERVAL_MS);
        continue;
      }

      await executeRun(supabase, rows[0]);
    } catch (err) {
      console.error('Worker loop error:', err);
      await sleep(POLL_INTERVAL_MS * 2);
    }
  }
}

main().catch((err) => {
  console.error('Fatal worker error:', err);
  process.exit(1);
});
