import { describe, expect, it } from 'vitest';
import { kindStats, summariseV6, dedupeFixtures } from '../v6-stats';
import type { SettledLine } from '../line-stats';

const row = (o: Partial<SettledLine>): SettledLine => ({ key: Math.random().toString() + '|1X2|null|H', runStartedAt: '2026-12-06T00:00:00Z', market: '1X2', tier: 'T1', verdict: null, stake: null, odds: 1.5, pFinal: 0.8, result: 'win', ...o });

describe('v6 stats (hand-checked)', () => {
  it('T1: 3 wins at 1.5 and 1 loss = 3 of 4, flat +0.5 units on 4 = +12.5%', () => {
    const k = kindStats([row({}), row({}), row({}), row({ result: 'loss' })], 'T1');
    expect(k.hitPct).toBe(75);
    expect(k.saidPct).toBeCloseTo(80, 9);
    expect(k.gapPts).toBeCloseTo(-5, 9);
    expect(k.flatUnits).toBeCloseTo(3 * 0.5 - 1, 9);
    expect(k.flatRoiPct).toBeCloseTo(12.5, 9);
  });
  it('EDGE profit at 1% a bet: win at 1.4 = +0.4, loss = -1', () => {
    const s = summariseV6([row({ isEdge: true, odds: 1.4 }), row({ isEdge: true, odds: 1.4, result: 'loss' })]);
    expect(s.edgeProfitPct).toBeCloseTo(-0.6, 9);
    expect(s.edgeSettled).toBe(2);
    expect(s.edgeProgress).toBeCloseTo((2 / 60) * 100, 9);
  });
  it('pushes are not decided and open picks do not count as settled', () => {
    const k = kindStats([row({ result: 'push' }), row({ result: null })], 'T1');
    expect(k.decided).toBe(0);
    expect(k.hitPct).toBeNull();
    expect(k.open).toBe(1);
  });
  it('same fixture in two runs counts once, newest run', () => {
    const d = dedupeFixtures([row({ key: 'F1|1X2|null|H', runStartedAt: '2026-12-01' }), row({ key: 'F1|OU|2.5|O', runStartedAt: '2026-12-05' })]);
    expect(d).toHaveLength(1);
    expect(d[0].market).toBe('1X2');
  });
});
