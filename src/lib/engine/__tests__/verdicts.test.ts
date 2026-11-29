import { describe, expect, it } from 'vitest';
import type { LadderLine } from '../apex-types';
import { parseSoftFactors, buildSearchPlan } from '../research';
import { autoVerdict } from '../verdicts';

const line = (over: Partial<LadderLine>): LadderLine => ({ market: 'OU', line: 2.5, side: 'over', label: 'Over 2.5 goals', pApex: 0.85, pBookie: 0.72, pFinal: 0.82, odds: 1.4, book: 'x', breakEven: 0.714, tier: 'T1', labels: [], ...over });

describe('auto verdict (matches below the Claude top 10)', () => {
  it('BET at 0.5u when the best line is T1, priced, and the match is not volatile', () => {
    const v = autoVerdict({ best: line({}), labels: [] });
    expect(v.verdict).toBe('BET');
    expect(v.stake).toBe(0.5);
    expect(v.source).toBe('code');
  });
  it('SKIP when volatile', () => {
    const v = autoVerdict({ best: line({}), labels: ['volatile'] });
    expect(v.verdict).toBe('SKIP');
    expect(v.skipReason).toContain('volatile');
  });
  it('SKIP when the best line is only T2', () => {
    expect(autoVerdict({ best: line({ tier: 'T2', pFinal: 0.7 }), labels: [] }).verdict).toBe('SKIP');
  });
  it('SKIP when a T1 line has no bookmaker price', () => {
    const v = autoVerdict({ best: line({ odds: null, breakEven: null }), labels: [] });
    expect(v.verdict).toBe('SKIP');
    expect(v.skipReason).toContain('price');
  });
  it('SKIP when there is no eligible line', () => {
    expect(autoVerdict({ best: null, labels: [] }).verdict).toBe('SKIP');
  });
});

describe('Gemini soft-factor parsing', () => {
  it('accepts aliases, clamps scores to -3..3, defaults the stat to goals', () => {
    const sf = parseSoftFactors({
      home: [{ factor: 'Tactics', score: '5', evidence: 'press suits this matchup', stats: ['Corners', 'nonsense'] }, { factor: 'injury', score: -2, evidence: 'striker out' }],
      away: [{ factor: 'unknown', score: 1, evidence: 'x' }],
      volatility: { score: 2, evidence: 'derby' },
    });
    expect(sf?.home[0]).toMatchObject({ factor: 'tactical', score: 3, stats: ['corners'] });
    expect(sf?.home[1]).toMatchObject({ factor: 'injuries', score: -2, stats: ['goals'] });
    expect(sf?.away).toHaveLength(0);
    expect(sf?.volatility.score).toBe(2);
  });
  it('returns null when nothing is usable, so Claude can fill the gap', () => {
    expect(parseSoftFactors(null)).toBeNull();
    expect(parseSoftFactors({ home: [], away: [] })).toBeNull();
    expect(parseSoftFactors('text')).toBeNull();
  });
});

describe('search plan', () => {
  it('is 4 searches per match: two team stats, news, preview', () => {
    const plan = buildSearchPlan({ fixtureId: '1', leagueCode: 'PL', leagueName: 'Premier League', home: { id: 1, name: 'Arsenal FC' }, away: { id: 2, name: 'Chelsea FC' }, kickoff: '2026-12-02T20:00:00Z' }, new Date('2026-11-29T00:00:00Z'));
    expect(plan).toHaveLength(4);
    expect(plan.filter((p) => p.kind === 'news')).toHaveLength(1);
    expect(plan[0].query).toContain('2026/2027');
  });
});
