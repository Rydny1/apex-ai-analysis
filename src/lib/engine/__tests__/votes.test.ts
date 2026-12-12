import { describe, expect, it } from 'vitest';
import { computeVotes, edgeVote, stakeForVotes } from '../votes';
import type { LadderLine } from '../apex-types';

const line = (overrides: Partial<LadderLine> = {}): LadderLine => ({
  market: 'OU', line: 2.5, side: 'over', label: 'Over 2.5 goals',
  pApex: 0.7, pBookie: 0.68, pFinal: 0.69, odds: 1.4, book: 'avg', breakEven: 0.71, tier: 'T2', labels: [],
  ...overrides,
});

describe('computeVotes', () => {
  it('gives 3 votes when the model agrees, no trap fired, and EDGE applies', () => {
    const r = computeVotes(line({ pApex: 0.8, pBookie: 0.7 }), [], true);
    expect(r).toEqual({ votes: 3, modelGeMarket: true, noTrap: true, edge: true });
  });
  it('gives 0 votes when the model is below market, a trap fired, and no EDGE', () => {
    const r = computeVotes(line({ pApex: 0.6, pBookie: 0.7 }), ['derby'], false);
    expect(r.votes).toBe(0);
  });
  it('model-ge-market is false with no market price', () => {
    const r = computeVotes(line({ pBookie: null }), [], false);
    expect(r.modelGeMarket).toBe(false);
  });
});

describe('stakeForVotes', () => {
  it('maps 0 votes to 1 unit, 1 to 1.5, 2+ to 2', () => {
    expect(stakeForVotes(0)).toBe(1);
    expect(stakeForVotes(1)).toBe(1.5);
    expect(stakeForVotes(2)).toBe(2);
    expect(stakeForVotes(3)).toBe(2);
  });
});

describe('edgeVote', () => {
  const lines = (homeOdds: number, awayOdds: number): LadderLine[] => [
    line({ market: '1X2', side: 'home', odds: homeOdds }),
    line({ market: '1X2', side: 'draw', odds: 4 }),
    line({ market: '1X2', side: 'away', odds: awayOdds }),
  ];
  it('is true for Benfica favourite in Primeira Liga at 1.30', () => {
    expect(edgeVote('PPL', 'Benfica', 'Casa Pia', lines(1.3, 7))).toBe(true);
  });
  it('is false outside Primeira Liga', () => {
    expect(edgeVote('PL', 'Benfica', 'Casa Pia', lines(1.3, 7))).toBe(false);
  });
  it('is false when the favourite is not a big-3 side', () => {
    expect(edgeVote('PPL', 'Braga', 'Casa Pia', lines(1.3, 7))).toBe(false);
  });
  it('is false when the odds are outside 1.20-1.45', () => {
    expect(edgeVote('PPL', 'Benfica', 'Casa Pia', lines(1.1, 10))).toBe(false);
    expect(edgeVote('PPL', 'Benfica', 'Casa Pia', lines(1.5, 6))).toBe(false);
  });
});
