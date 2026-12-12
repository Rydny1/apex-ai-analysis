import { describe, expect, it } from 'vitest';
import { byMarketChance, gateBest, gatedLines, isGated } from '../gate';
import type { LadderLine } from '../apex-types';

const line = (overrides: Partial<LadderLine> = {}): LadderLine => ({
  market: 'OU', line: 2.5, side: 'over', label: 'Over 2.5 goals',
  pApex: 0.7, pBookie: 0.7, pFinal: 0.7, odds: 1.4, book: 'avg', breakEven: 0.71, tier: 'T2', labels: [],
  ...overrides,
});

describe('isGated', () => {
  it('passes a line at 70% market chance and 1.4 odds', () => {
    expect(isGated(line())).toBe(true);
  });
  it('excludes a draw even at a qualifying chance and odds', () => {
    expect(isGated(line({ side: 'draw', market: '1X2' }))).toBe(false);
  });
  it('excludes odds above 1.60', () => {
    expect(isGated(line({ odds: 1.61 }))).toBe(false);
  });
  it('excludes odds below 1.25', () => {
    expect(isGated(line({ odds: 1.24 }))).toBe(false);
  });
  it('excludes market chance below 65%', () => {
    expect(isGated(line({ pBookie: 0.649 }))).toBe(false);
  });
  it('excludes a line with no bookmaker price', () => {
    expect(isGated(line({ pBookie: null, odds: null }))).toBe(false);
  });
});

describe('gatedLines / gateBest', () => {
  it('a match with no priced line gates nothing', () => {
    const lines = [line({ pBookie: null, odds: null }), line({ pBookie: 0.5, odds: 1.4 })];
    expect(gatedLines(lines)).toEqual([]);
    expect(gateBest(lines)).toBeNull();
  });
  it('picks the gated line with the highest market chance', () => {
    const lines = [line({ pBookie: 0.66, odds: 1.5 }), line({ pBookie: 0.9, odds: 1.3 }), line({ pBookie: 0.4, odds: 1.4 })];
    expect(gateBest(lines)?.pBookie).toBe(0.9);
  });
});

describe('byMarketChance', () => {
  it('ranks the higher market chance first', () => {
    const a = { gateBest: line({ pBookie: 0.7 }) };
    const b = { gateBest: line({ pBookie: 0.9 }) };
    expect(byMarketChance(a, b)).toBeGreaterThan(0);
  });
});
