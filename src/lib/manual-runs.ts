// Pure helpers for the "Run now" button: the rolling-7-day cap and the schedule.
// No server-only import so vitest can reach it.

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ManualQuota {
  used: number;
  limit: number;
  remaining: number;
  /** When the next slot frees up, if the cap is reached. */
  nextSlotAt: Date | null;
}

// Rolling window: a manual run stops counting exactly 7 days after it was requested.
export function manualQuota(requestedAt: Date[], now: Date, limit: number): ManualQuota {
  const live = requestedAt.filter((d) => now.getTime() - d.getTime() < 7 * DAY_MS).sort((a, b) => a.getTime() - b.getTime());
  const remaining = Math.max(0, limit - live.length);
  // the slot that frees first is the oldest run inside the window
  const nextSlotAt = remaining === 0 && live.length > 0 ? new Date(live[live.length - limit].getTime() + 7 * DAY_MS) : null;
  return { used: live.length, limit, remaining, nextSlotAt };
}

// Scheduled runs are Tuesday and Friday 06:00 UTC (see .github/workflows/apex-run.yml).
export function nextScheduledRuns(now: Date, count = 2): Date[] {
  const out: Date[] = [];
  for (let i = 0; out.length < count && i < 15; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i, 6, 0, 0));
    if ((d.getUTCDay() === 2 || d.getUTCDay() === 5) && d.getTime() > now.getTime()) out.push(d);
  }
  return out;
}
