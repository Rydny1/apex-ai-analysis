import { describe, expect, it } from 'vitest';
import { sortBets, type LineView, type MatchView } from '../run-data';

const line = (over: Partial<LineView>): LineView => ({
  id: Math.random().toString(),
  market: '1X2',
  line: null,
  side: 'home',
  label: 'Home',
  pApex: 0.7,
  pBookie: 0.7,
  pFinal: 0.7,
  odds: 1.4,
  book: null,
  breakeven: null,
  isBest: false,
  rank: 1,
  tier: 'T1',
  verdict: 'BET',
  stake: 1,
  reasons: null,
  labels: [],
  result: null,
  isPick: true,
  isEdge: false,
  votes: 0,
  trapTags: [],
  ...over,
});

const match = (over: Partial<MatchView> & { chosen: LineView | null }): MatchView => ({
  id: Math.random().toString(),
  fixtureId: '1',
  league: 'PL',
  competition: 'Premier League',
  home: 'Home',
  away: 'Away',
  kickoff: '2026-12-13T00:00:00Z',
  labels: [],
  dataConfidence: null,
  research: null,
  soft: null,
  lines: [],
  best: null,
  ...over,
});

describe('sortBets: BET-only output', () => {
  it('drops SKIP and ungated matches, keeping BET only', () => {
    const matches = [match({ chosen: line({ verdict: 'BET' }) }), match({ chosen: line({ verdict: 'SKIP' }) }), match({ chosen: null })];
    const out = sortBets(matches);
    expect(out).toHaveLength(1);
    expect(out[0].chosen?.verdict).toBe('BET');
  });

  it('ranks by vote count first, then by market chance', () => {
    const low = match({ chosen: line({ votes: 0, pFinal: 0.9 }) });
    const high = match({ chosen: line({ votes: 2, pFinal: 0.66 }) });
    const sameVotesHigherChance = match({ chosen: line({ votes: 0, pFinal: 0.95 }) });
    const out = sortBets([low, high, sameVotesHigherChance]);
    expect(out[0]).toBe(high);
    expect(out[1]).toBe(sameVotesHigherChance);
    expect(out[2]).toBe(low);
  });
});
