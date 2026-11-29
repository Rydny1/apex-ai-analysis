// Which days a run covers. Tuesday run: Tue to Fri. Friday run: Fri to Mon.
// Manual run (or any other day): the next 4 days.
const DAY_MS = 24 * 60 * 60 * 1000;

export function computeWindow(now: Date, trigger: 'cron' | 'manual', days?: number): { from: Date; to: Date } {
  if (days !== undefined) return { from: now, to: new Date(now.getTime() + days * DAY_MS) };
  const endOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
  if (trigger === 'cron') {
    const dow = now.getUTCDay();
    if (dow === 2 || dow === 5) return { from: now, to: endOfDay(new Date(now.getTime() + 3 * DAY_MS)) };
  }
  return { from: now, to: new Date(now.getTime() + 4 * DAY_MS) };
}
