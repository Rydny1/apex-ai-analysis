import { describe, expect, it } from 'vitest';
import { manualQuota, nextScheduledRuns } from '../manual-runs';

const now = new Date('2026-12-04T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe('manual run cap', () => {
  it('counts only runs inside the rolling 7 days', () => {
    const q = manualQuota([daysAgo(1), daysAgo(8)], now, 2);
    expect(q.used).toBe(1);
    expect(q.remaining).toBe(1);
    expect(q.nextSlotAt).toBeNull();
  });
  it('blocks at the cap and says when the oldest run falls out of the window', () => {
    const q = manualQuota([daysAgo(1), daysAgo(3)], now, 2);
    expect(q.remaining).toBe(0);
    expect(q.nextSlotAt?.toISOString()).toBe(new Date(daysAgo(3).getTime() + 7 * 86_400_000).toISOString());
  });
  it('a run exactly 7 days old no longer counts', () => {
    expect(manualQuota([daysAgo(7)], now, 2).used).toBe(0);
  });
});

describe('schedule', () => {
  it('lists the next Tuesday and Friday 06:00 UTC runs', () => {
    const runs = nextScheduledRuns(new Date('2026-11-29T10:00:00Z'));
    expect(runs.map((r) => r.toISOString())).toEqual(['2026-12-01T06:00:00.000Z', '2026-12-04T06:00:00.000Z']);
  });
  it('skips a run time that has already passed today', () => {
    const runs = nextScheduledRuns(new Date('2026-12-01T07:00:00Z'));
    expect(runs[0].toISOString()).toBe('2026-12-04T06:00:00.000Z');
  });
});
