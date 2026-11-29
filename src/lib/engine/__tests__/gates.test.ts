import { describe, expect, it } from 'vitest';
import type { LadderLine, Verdict } from '../apex-types';
import { parseStage } from '../stage';
import { byPriority, gateVerdict } from '../verdicts';

const line = (over: Partial<LadderLine>): LadderLine => ({ market: 'OU', line: 2.5, side: 'over', label: 'Over 2.5 goals', pApex: 0.85, pBookie: 0.72, pFinal: 0.82, odds: 1.4, book: 'x', breakEven: 0.714, tier: 'T1', labels: [], ...over });
const bet: Verdict = { verdict: 'BET', stake: 1, reasons: ['a', 'b', 'c'], caseAgainst: 'x', confidence: 70, skipReason: null, lineIndex: 0, source: 'claude' };

describe('Claude BET gate', () => {
  it('a priced T1 or T2 line stands', () => {
    expect(gateVerdict(bet, line({})).verdict).toBe('BET');
    expect(gateVerdict(bet, line({ tier: 'T2', pFinal: 0.7 })).verdict).toBe('BET');
  });
  it('a tracked line (below 60%) is never a pick', () => {
    const v = gateVerdict(bet, line({ tier: 'TRACKED', pFinal: 0.55 }));
    expect(v.verdict).toBe('SKIP');
    expect(v.stake).toBe(0);
    expect(v.skipReason).toContain('below 60%');
  });
  it('a line with no bookmaker price is never a pick', () => {
    const v = gateVerdict(bet, line({ odds: null, breakEven: null }));
    expect(v.verdict).toBe('SKIP');
    expect(v.skipReason).toContain('price');
  });
  it('no line at all is a SKIP, and a SKIP is left alone', () => {
    expect(gateVerdict(bet, undefined).verdict).toBe('SKIP');
    const skip: Verdict = { ...bet, verdict: 'SKIP', stake: 0, skipReason: 'chaos' };
    expect(gateVerdict(skip, line({ odds: null }))).toEqual(skip);
  });
});

describe('priority order for the paid stages', () => {
  it('priced matches come before unpriced ones, even at a lower probability', () => {
    const unpriced = { best: line({ odds: null, pFinal: 0.93 }) };
    const priced = { best: line({ odds: 1.3, pFinal: 0.8 }) };
    const none = { best: null };
    expect([unpriced, none, priced].sort(byPriority)).toEqual([priced, unpriced, none]);
  });
  it('within the same group, best final probability first', () => {
    const a = { best: line({ pFinal: 0.7 }) };
    const b = { best: line({ pFinal: 0.85 }) };
    expect([a, b].sort(byPriority)[0]).toBe(b);
  });
});

describe('stage parsing for the failure email', () => {
  it('reads the stage out of a progress line', () => {
    expect(parseStage('[ 25%] S3 researching matches')).toBe('S3 researching matches');
    expect(parseStage('[100%] Done')).toBe('Done');
  });
  it('ignores ordinary log lines', () => {
    expect(parseStage('  PL: 16 matches in window')).toBeNull();
    expect(parseStage('S1 done: 60 fixtures')).toBeNull();
  });
});
