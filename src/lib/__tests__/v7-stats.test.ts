import { describe, expect, it } from 'vitest';
import { dedupeFixtures, summariseV7 } from '../v7-stats';
import type { SettledLine } from '../line-stats';

const row = (over: Partial<SettledLine>): SettledLine => ({
  key: 'fixture1|1X2|null|home',
  runStartedAt: '2026-11-29T00:00:00Z',
  market: '1X2',
  tier: 'T1',
  verdict: 'BET',
  stake: 1,
  odds: 1.4,
  pFinal: 0.8,
  result: 'win',
  votes: 0,
  ...over,
});

describe('dedupeFixtures (v7)', () => {
  it('keeps the newest run only, by fixture id (the part of the key before the first |)', () => {
    const rows = [
      { ...row({ result: 'loss' }), key: 'fixture1|1X2|null|home', runStartedAt: '2026-11-29T00:00:00Z' },
      { ...row({ result: 'win' }), key: 'fixture1|1X2|null|home', runStartedAt: '2026-12-01T00:00:00Z' },
    ];
    const out = dedupeFixtures(rows);
    expect(out).toHaveLength(1);
    expect(out[0].result).toBe('win');
  });
});

describe('summariseV7: BET-only output', () => {
  it('counts only BET verdicts in the overall record; a SKIP never shows up as a pick', () => {
    const s = summariseV7([row({ key: 'f1|1X2|null|home', verdict: 'BET', result: 'win' }), row({ key: 'f2|1X2|null|home', verdict: 'SKIP', result: 'win' })]);
    expect(s.overall.picks).toBe(1);
    expect(s.overall.wins).toBe(1);
  });

  it('groups BET hit rate by vote count, 2 and 3 votes pooled as "2+"', () => {
    const s = summariseV7([
      row({ key: 'f1|1X2|null|home', votes: 0, result: 'loss' }),
      row({ key: 'f2|1X2|null|home', votes: 1, result: 'win' }),
      row({ key: 'f3|1X2|null|home', votes: 2, result: 'win' }),
      row({ key: 'f4|1X2|null|home', votes: 3, result: 'win' }),
    ]);
    const byLabel = new Map(s.byVotes.map((v) => [v.label, v.stats]));
    expect(byLabel.get('0')!.decided).toBe(1);
    expect(byLabel.get('0')!.hitPct).toBe(0);
    expect(byLabel.get('1')!.hitPct).toBe(100);
    expect(byLabel.get('2+')!.decided).toBe(2);
    expect(byLabel.get('2+')!.wins).toBe(2);
  });

  it('the gate check compares BET against SKIP inside the same market gate', () => {
    const s = summariseV7([
      row({ key: 'f1|1X2|null|home', verdict: 'BET', result: 'win' }),
      row({ key: 'f2|1X2|null|home', verdict: 'BET', result: 'loss' }),
      row({ key: 'f3|1X2|null|home', verdict: 'SKIP', result: 'win' }),
      row({ key: 'f4|1X2|null|home', verdict: 'SKIP', result: 'win' }),
      row({ key: 'f5|1X2|null|home', verdict: 'SKIP', result: 'loss' }),
    ]);
    expect(s.gate.bet.hitPct).toBeCloseTo(50, 9);
    expect(s.gate.skip.hitPct).toBeCloseTo(66.667, 2);
    expect(s.gate.settled).toBe(2);
    expect(s.gate.progress).toBeCloseTo((2 / 60) * 100, 9);
  });
});
