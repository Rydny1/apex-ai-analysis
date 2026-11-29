// What the Run page and GET /api/run show: the manual-run quota, the schedule, the live run.
// Server only, and only for the admin (it reads with the service role).
import 'server-only';
import { createAdminClient } from './supabase/admin';
import { config } from './config';
import { manualQuota, nextScheduledRuns } from './manual-runs';
import type { RunState } from '@/components/RunBar';

const LIVE_WINDOW_MS = 90 * 60 * 1000; // a 'running' row older than this is a run that died, not a live one

export async function loadRunState(): Promise<RunState> {
  const db = createAdminClient();
  const now = new Date();
  const [{ data: manual }, { data: live }, { data: latest }, { data: queuedRows }] = await Promise.all([
    db.from('manual_runs').select('created_at').gte('created_at', new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()),
    db.from('runs').select('id, progress_pct, progress_stage, started_at').eq('status', 'running').gte('started_at', new Date(now.getTime() - LIVE_WINDOW_MS).toISOString()).order('started_at', { ascending: false }).limit(1),
    db.from('runs').select('id, status, completed_at, error').order('started_at', { ascending: false }).limit(1),
    // a request nobody has claimed for 45 minutes is stuck, not queued: do not show it as waiting forever
    db.from('manual_runs').select('id').eq('status', 'queued').gte('created_at', new Date(now.getTime() - 45 * 60 * 1000).toISOString()).limit(1),
  ]);
  const quota = manualQuota((manual ?? []).map((r) => new Date(r.created_at as string)), now, config.github.manualRunsPerWeek);
  return {
    quota: { ...quota, nextSlotAt: quota.nextSlotAt?.toISOString() ?? null },
    scheduled: nextScheduledRuns(now).map((d) => d.toISOString()),
    live: (live?.[0] as RunState['live']) ?? null,
    latest: (latest?.[0] as RunState['latest']) ?? null,
    queued: (queuedRows ?? []).length > 0,
    dispatchConfigured: Boolean(config.github.dispatchToken),
  };
}
