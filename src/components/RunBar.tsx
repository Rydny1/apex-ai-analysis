'use client';

// The top of the Run page. Shows the next scheduled runs, how many manual runs are left in
// the rolling 7 days, the "Run now" button, and live progress while a run is going. A run
// executes on GitHub Actions, so progress is read from the `runs` row through GET /api/run.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export interface RunState {
  quota: { used: number; limit: number; remaining: number; nextSlotAt: string | null };
  scheduled: string[];
  live: { id: string; progress_pct: number; progress_stage: string; started_at: string } | null;
  latest: { id: string; status: string; completed_at: string | null; error: string | null } | null;
  queued: boolean;
  dispatchConfigured: boolean;
}

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function RunBar({ initial }: { initial: RunState }) {
  const router = useRouter();
  const [state, setState] = useState<RunState>(initial);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasLive = useRef(Boolean(initial.live));
  const [startedAtMs, setStartedAtMs] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/run', { cache: 'no-store' });
      if (res.ok) setState((await res.json()) as RunState);
    } catch {
      /* a missed poll is fine, the next one catches up */
    }
  }, []);

  const live = state.live;
  // the request is over once its run has shown up as live, or has already finished since we asked
  const finishedSinceStart = starting && state.latest?.completed_at ? new Date(state.latest.completed_at).getTime() > startedAtMs : false;
  const waitingForGithub = starting && !live && !finishedSinceStart;
  const queued = !live && state.queued;
  const busy = Boolean(live) || waitingForGithub || queued;

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [busy, refresh]);

  // a run that was live and is no longer: go and look at it
  useEffect(() => {
    if (wasLive.current && !state.live && state.latest?.status === 'completed') router.push(`/results/${state.latest.id}`);
    wasLive.current = Boolean(state.live);
  }, [state.live, state.latest, router]);

  // GitHub can take a while to pick a run up; do not spin forever
  useEffect(() => {
    if (!waitingForGithub) return;
    const t = setTimeout(() => {
      setStarting(false);
      setError('GitHub has not started the run yet. Check the Actions tab of the repository.');
    }, 120_000);
    return () => clearTimeout(t);
  }, [waitingForGithub]);

  async function runNow() {
    setError(null);
    setStarting(true);
    setStartedAtMs(Date.now());
    const res = await fetch('/api/run', { method: 'POST' });
    const body = (await res.json().catch(() => ({}))) as { error?: string; queued?: boolean };
    if (!res.ok) {
      setStarting(false);
      setError(body.error ?? 'The run could not be started.');
      return;
    }
    // a queued request is tracked by the queue state from here on, not by the "waiting for GitHub" timer
    if (body.queued) setStarting(false);
    await refresh();
  }

  const blocked = busy || state.quota.remaining <= 0;
  const reason = live
    ? 'A run is in progress.'
    : state.quota.remaining <= 0
      ? `Cap reached. Next slot ${state.quota.nextSlotAt ? when(state.quota.nextSlotAt) : 'soon'} Riga.`
      : null;

  return (
    <div className="rounded-lg border border-hair bg-elevated px-5 py-4">
      {busy ? (
        <div role="status" aria-live="polite">
          <div className="flex items-center justify-between text-[13px]">
            <span className="flex items-center gap-2 text-ink">
              <span className="neon-dot h-1.5 w-1.5 rounded-full" aria-hidden="true" />
              {live ? live.progress_stage : queued ? 'Queued: GitHub starts it within about 5 minutes' : 'Sending the request'}
            </span>
            <span className="tabular font-mono text-ink-muted">{live ? `${live.progress_pct}%` : '...'}</span>
          </div>
          <div className="neon-sweep relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-inset">
            <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out" style={{ width: `${live ? live.progress_pct : 3}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-ink-muted">A full run takes about 5 to 15 minutes. You can leave this page; the email arrives when it finishes. A new run needs a free slot, so the button stays off until this one ends.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-[13px]">
            <div className="text-ink">
              <span className="text-ink-muted">Next scheduled</span>
              <div className="tabular mt-1 flex flex-wrap gap-x-5 gap-y-0.5 font-mono text-[14px] text-ink">
                {state.scheduled.length === 0 ? <span>none</span> : state.scheduled.map((d) => <span key={d}>{when(d)}</span>)}
              </div>
            </div>
            <div className="text-ink-muted">
              Manual runs: <span className="tabular font-mono text-ink-secondary">{state.quota.remaining} of {state.quota.limit}</span> left this week
            </div>
          </div>
          <button
            type="button"
            onClick={runNow}
            disabled={blocked}
            title={reason ?? undefined}
            className="flex min-h-[44px] items-center gap-2 rounded-lg border border-accent/50 bg-accent/10 px-5 py-2 text-[13px] font-medium text-accent transition-colors hover:border-neon/70 hover:bg-neon/10 hover:text-neon disabled:cursor-not-allowed disabled:opacity-50"
          >
            Run now
          </button>
        </div>
      )}
      {reason && !busy ? <p className="mt-2 text-[12px] text-warning">{reason}</p> : null}
      {error ? (
        <p className="mt-2 text-[12px] text-loss" role="alert">
          {error}
        </p>
      ) : null}
      {state.latest?.status === 'failed' && !live ? <p className="mt-2 text-[12px] text-loss">The last run failed: {state.latest.error ?? 'unknown error'}</p> : null}
    </div>
  );
}
