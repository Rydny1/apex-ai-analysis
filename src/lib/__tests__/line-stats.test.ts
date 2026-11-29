import { describe, expect, it } from 'vitest';
import { calibration, dedupeLatest, groupOf, hitRecord, summarise, unitsSummary, type SettledLine } from '../line-stats';

const row = (over: Partial<SettledLine>): SettledLine => ({ key: Math.random().toString(), runStartedAt: '2026-11-29T00:00:00Z', market: 'OU', tier: 'T1', verdict: null, stake: null, odds: null, pFinal: 0.85, result: 'win', ...over });

describe('hit rate', () => {
  it('pushes and voids are not decided', () => {
    const h = hitRecord([row({ result: 'win' }), row({ result: 'win' }), row({ result: 'loss' }), row({ result: 'push' }), row({ result: 'void' }), row({ result: null })]);
    expect(h).toMatchObject({ wins: 2, losses: 1, pushes: 1, decided: 3 });
    expect(h.hitRatePct).toBeCloseTo(66.667, 2);
  });
  it('no decided lines gives no percentage, not 0', () => {
    expect(hitRecord([row({ result: null })]).hitRatePct).toBeNull();
  });
});

describe('units (hand-checked)', () => {
  it('win 2u at 1.5 = +1, loss 1u = -1, push 0: 0u on 3u staked (the push is not staked)', () => {
    const u = unitsSummary([
      row({ verdict: 'BET', stake: 2, odds: 1.5, result: 'win' }),
      row({ verdict: 'BET', stake: 1, odds: 1.8, result: 'loss' }),
      row({ verdict: 'BET', stake: 1, odds: 1.4, result: 'push' }),
    ]);
    expect(u.units).toBeCloseTo(0, 9);
    expect(u.staked).toBe(3);
    expect(u.roiPct).toBeCloseTo(0, 9);
  });
  it('a pick with no price is counted as unpriced, never invented', () => {
    const u = unitsSummary([row({ verdict: 'BET', stake: 1, odds: null, result: 'win' })]);
    expect(u.unpriced).toBe(1);
    expect(u.units).toBe(0);
    expect(u.roiPct).toBeNull();
  });
  it('ignores lines that were not BETs', () => {
    expect(unitsSummary([row({ verdict: 'SKIP', stake: 1, odds: 2, result: 'win' })]).staked).toBe(0);
  });
});

describe('calibration buckets', () => {
  it('compares predicted with actual per bucket', () => {
    const rows = [
      row({ pFinal: 0.65, result: 'win' }),
      row({ pFinal: 0.65, result: 'loss' }),
      row({ pFinal: 0.85, result: 'win' }),
      row({ pFinal: 0.85, result: 'win' }),
      row({ pFinal: 0.95, result: 'win' }),
      row({ pFinal: 0.95, result: 'push' }),
    ];
    const b = calibration(rows);
    expect(b[0]).toMatchObject({ label: '60-70%', n: 2, actualPct: 50 });
    expect(b[0].predictedPct).toBeCloseTo(65, 9);
    expect(b[2]).toMatchObject({ label: '80-90%', n: 2, actualPct: 100 });
    expect(b[3]).toMatchObject({ label: '90%+', n: 1, actualPct: 100 });
    expect(b[1].n).toBe(0);
    expect(b[1].actualPct).toBeNull();
  });
});

describe('dedupe and grouping', () => {
  it('the same line from two runs counts once, from the newest run', () => {
    const out = dedupeLatest([row({ key: 'a', runStartedAt: '2026-11-29', result: null }), row({ key: 'a', runStartedAt: '2026-12-01', result: 'win' }), row({ key: 'b' })]);
    expect(out).toHaveLength(2);
    expect(out.find((r) => r.key === 'a')?.result).toBe('win');
  });
  it('market groups', () => {
    expect(groupOf('AH')).toBe('Match result');
    expect(groupOf('BTTS')).toBe('Goals');
    expect(groupOf('CRN_OU')).toBe('Corners');
    expect(groupOf('SOT_TT_HOME')).toBe('Shots on target');
  });
  it('summary only counts shown tiers for calibration and picks for units', () => {
    const s = summarise([row({ key: '1', tier: 'T1', result: 'win', verdict: 'BET', stake: 1, odds: 2 }), row({ key: '2', tier: 'TRACKED', pFinal: 0.4, result: 'loss' })]);
    expect(s.settledLines).toBe(1);
    expect(s.picks.units).toBe(1);
    expect(s.byTier[0].shown.wins).toBe(1);
  });
});
