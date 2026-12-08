import { describe, expect, it } from 'vitest';
import { powerDevig } from '../devig';
import { buildV6Lines } from '../consensus';
import { decorate, edgeLine, isBig3, isQuarterLine, pickForMatch, ruleAPick, tierOf } from '../picks';
import { endOfRigaDay } from '../run';
import type { NormQuote } from '../../../data/odds';

const q = (book: string, market: string, line: number | null, side: string, groupKey: string, odds: number): NormQuote => ({ book, market, line, side, groupKey, odds });

describe('powerDevig', () => {
  it('a fair market is left alone', () => {
    const p = powerDevig([1.5, 3]);
    expect(p[0]).toBeCloseTo(2 / 3, 6);
    expect(p[1]).toBeCloseTo(1 / 3, 6);
  });
  it('a symmetric market splits 50/50', () => {
    expect(powerDevig([1.9, 1.9])[0]).toBeCloseTo(0.5, 6);
  });
  it('sums to 1 and gives the favourite more than the plain method (hand check: 0.7143 / 1.0268 = 0.6957)', () => {
    const p = powerDevig([1.4, 3.2]);
    expect(p[0] + p[1]).toBeCloseTo(1, 9);
    expect(p[0]).toBeGreaterThan(0.6957);
  });
});

describe('tiers', () => {
  it('T1 from 80%, T2 from 70%, else tracked', () => {
    expect(tierOf(0.8)).toBe('T1');
    expect(tierOf(0.7999)).toBe('T2');
    expect(tierOf(0.7)).toBe('T2');
    expect(tierOf(0.6999)).toBe('TRACKED');
  });
});

describe('buildV6Lines', () => {
  const two = (book: string, h: number, a: number) => [q(book, 'OU', 2.5, 'over', 'OU|2.5', h), q(book, 'OU', 2.5, 'under', 'OU|2.5', a)];
  it('takes the median fair chance and the average price over complete markets', () => {
    const lines = buildV6Lines([...two('A', 1.9, 1.9), ...two('B', 1.8, 2.0), ...two('C', 1.9, 1.9)]);
    const over = lines.find((l) => l.side === 'over')!;
    expect(over.nBooks).toBe(3);
    expect(over.avgOdds).toBeCloseTo((1.9 + 1.8 + 1.9) / 3, 9);
    expect(over.bestOdds).toBe(1.9);
    expect(over.p).toBeCloseTo(0.5, 6); // median of 0.5, ~0.526, 0.5
  });
  it('skips an incomplete market and markets we never proved', () => {
    const lines = buildV6Lines([q('A', 'OU', 2.5, 'over', 'OU|2.5', 1.9), q('A', 'BTTS', null, 'yes', 'BTTS', 1.8)]);
    expect(lines).toHaveLength(0);
  });
});

describe('picks', () => {
  const mk = (p: number, avgOdds: number, extra: Partial<Parameters<typeof decorate>[0][number]> = {}) =>
    decorate([{ market: '1X2', line: null, side: 'home', p, avgOdds, bestOdds: avgOdds, bestBook: 'X', nBooks: 6, ...extra }], 'Home', 'Away')[0];
  it('rule A needs 70%+ and a payout of at least 1.20; it no longer needs the price to beat break-even', () => {
    expect(ruleAPick([mk(0.75, 1.4)])).not.toBeNull();
    expect(ruleAPick([mk(0.75, 1.3)])).not.toBeNull(); // 0.75 x 1.30 = 0.975: below break-even, still a pick (no edge, no stake)
    expect(ruleAPick([mk(0.75, 1.15)])).toBeNull(); // pays too little
    expect(ruleAPick([mk(0.69, 1.6)])).toBeNull();
    // a typical market: a 74% favourite at 1.30 once the bookmaker margin is in
    expect(ruleAPick([mk(0.74, 1.3), mk(0.62, 1.6)])?.p).toBe(0.74);
  });
  it('quarter-line handicaps and non-2.5 totals are never picks', () => {
    expect(isQuarterLine(-0.25)).toBe(true);
    expect(isQuarterLine(-0.5)).toBe(false);
    expect(ruleAPick([mk(0.8, 1.4, { market: 'AH', line: -0.75, side: 'home' })])).toBeNull();
    expect(ruleAPick([mk(0.8, 1.4, { market: 'OU', line: 3.5, side: 'under' })])).toBeNull();
  });
  it('knows the Portugal big 3 by their API names', () => {
    for (const n of ['Sport Lisboa e Benfica', 'SL Benfica', 'FC Porto', 'Porto', 'Sporting Clube de Portugal', 'Sporting CP']) expect(isBig3(n)).toBe(true);
    for (const n of ['Sporting Clube de Braga', 'Vitória SC', 'Gil Vicente FC']) expect(isBig3(n)).toBe(false);
  });
  it('EDGE: Primeira Liga big 3 favourite at average odds 1.45 or less, 1% stake, no stake on T1/T2', () => {
    const lines = decorate(
      [
        { market: '1X2', line: null, side: 'home', p: 0.7, avgOdds: 1.4, bestOdds: 1.45, bestBook: 'X', nBooks: 6 },
        { market: '1X2', line: null, side: 'away', p: 0.1, avgOdds: 8, bestOdds: 8.5, bestBook: 'X', nBooks: 6 },
      ],
      'FC Porto',
      'Gil Vicente FC',
    );
    expect(edgeLine('PPL', 'FC Porto', 'Gil Vicente FC', lines)?.side).toBe('home');
    expect(edgeLine('PL', 'FC Porto', 'Gil Vicente FC', lines)).toBeNull();
    const p = pickForMatch('PPL', 'FC Porto', 'Gil Vicente FC', lines)!;
    expect(p.kind).toBe('EDGE');
    expect(p.stakePct).toBe(1);
    const t = pickForMatch('PL', 'Arsenal', 'Wolves', decorate([{ market: '1X2', line: null, side: 'home', p: 0.85, avgOdds: 1.25, bestOdds: 1.25, bestBook: 'X', nBooks: 6 }], 'Arsenal', 'Wolves'))!;
    expect(t.kind).toBe('T1');
    expect(t.stakePct).toBe(0);
  });
  it('a big 3 favourite above 1.45 is not an EDGE', () => {
    const lines = decorate([{ market: '1X2', line: null, side: 'home', p: 0.62, avgOdds: 1.6, bestOdds: 1.6, bestBook: 'X', nBooks: 6 }, { market: '1X2', line: null, side: 'away', p: 0.2, avgOdds: 4, bestOdds: 4, bestBook: 'X', nBooks: 6 }], 'Benfica', 'Braga');
    expect(edgeLine('PPL', 'Benfica', 'Braga', lines)).toBeNull();
  });
});

describe('endOfRigaDay', () => {
  it('ends on the same Riga date (winter, UTC+2)', () => {
    const end = endOfRigaDay(new Date('2026-12-06T10:00:00Z'));
    expect(end.toISOString().slice(0, 16)).toBe('2026-12-06T21:59'); // 23:59 Riga
  });
});
