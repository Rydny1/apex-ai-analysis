import { describe, expect, it } from 'vitest';
import type { Consensus } from '../../data/odds';
import { lineKey } from '../../data/odds';
import { blendLines, detectLineMove, generateLadder, isEligibleBest, pickBest } from '../ladder';
import { buildMatchModel, PRIORS, shiftsFromSoftFactors, type LeagueBaselines } from '../stat-model';
import type { LadderLine, SoftFactors } from '../apex-types';
import { tierOf } from '../pipeline/tiering';

const baselines: LeagueBaselines = {
  goals: { homeMean: 1, awayMean: 1, phi: 1, n: 100, source: 'table' },
  corners: { homeMean: PRIORS.corners.home, awayMean: PRIORS.corners.away, phi: 1.25, n: 0, source: 'prior' },
  sot: { homeMean: PRIORS.sot.home, awayMean: PRIORS.sot.away, phi: 1.35, n: 0, source: 'prior' },
};

// league-average teams with no rows -> lambda is exactly the league venue mean (goals 1 v 1)
const model = buildMatchModel({ homeRows: [], awayRows: [], baselines, shifts: { home: {}, away: {} } });
const raw = generateLadder(model, 'Arsenal', 'Chelsea');
const find = (market: string, line: number | null, side: string) => raw.find((l) => l.market === market && l.line === line && l.side === side)!;

describe('ladder: goals markets come from one score grid', () => {
  it('model sanity: average teams, lambda 1 v 1', () => {
    expect(model.lambda.goals.home).toBeCloseTo(1, 9);
    expect(model.lambda.goals.away).toBeCloseTo(1, 9);
  });
  it('1X2 sums to 1 and matches the hand value 0.34575 / 0.3085 / 0.34575', () => {
    const h = find('1X2', null, 'home').pApex;
    const d = find('1X2', null, 'draw').pApex;
    const a = find('1X2', null, 'away').pApex;
    expect(h + d + a).toBeCloseTo(1, 6);
    expect(d).toBeCloseTo(0.3085, 4);
    expect(h).toBeCloseTo(0.34575, 4);
  });
  it('double chance = sums of 1X2; draw no bet = win / (1 - draw)', () => {
    const h = find('1X2', null, 'home').pApex;
    const d = find('1X2', null, 'draw').pApex;
    expect(find('DC', null, '1X').pApex).toBeCloseTo(h + d, 9);
    expect(find('DNB', null, 'home').pApex).toBeCloseTo(h / (1 - d), 9);
  });
  it('Asian handicap -0.5 for the home side is the same bet as home to win', () => {
    expect(find('AH', -0.5, 'home').pApex).toBeCloseTo(find('1X2', null, 'home').pApex, 9);
    // grid is cut at 10 goals a side, so the complement differs by ~1e-8
    expect(find('AH', 0.5, 'away').pApex).toBeCloseTo(1 - find('1X2', null, 'home').pApex, 6);
  });
  it('whole-number handicap strips the push: win / (win + loss)', () => {
    const p = find('AH', -1, 'home').pApex;
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(find('1X2', null, 'home').pApex);
  });
  it('AH 0 pushes on a draw exactly like DNB, and is labelled "<team> draw no bet"', () => {
    const home0 = find('AH', 0, 'home');
    const away0 = find('AH', 0, 'away');
    expect(home0.pApex).toBeCloseTo(find('DNB', null, 'home').pApex, 9);
    expect(away0.pApex).toBeCloseTo(find('DNB', null, 'away').pApex, 9);
    expect(home0.label).toBe('Arsenal draw no bet');
    expect(away0.label).toBe('Chelsea draw no bet');
  });
  it('Over 2.5 = 0.3233, BTTS yes = (1 - e^-1)^2 = 0.3996, over + under = 1', () => {
    expect(find('OU', 2.5, 'over').pApex).toBeCloseTo(1 - Math.exp(-2) * 5, 5);
    expect(find('BTTS', null, 'yes').pApex).toBeCloseTo((1 - Math.exp(-1)) ** 2, 6);
    expect(find('OU', 2.5, 'over').pApex + find('OU', 2.5, 'under').pApex).toBeCloseTo(1, 9);
  });
  it('team total over 0.5 = 1 - e^-1', () => {
    expect(find('TT_HOME', 0.5, 'over').pApex).toBeCloseTo(1 - Math.exp(-1), 6);
  });
  it('win + over 1.5 is below plain win; win + BTTS is below plain win', () => {
    expect(find('WIN_O15', null, 'home').pApex).toBeLessThan(find('1X2', null, 'home').pApex);
    expect(find('WIN_BTTS', null, 'home').pApex).toBeLessThan(find('WIN_O15', null, 'home').pApex);
  });
});

describe('ladder: stat markets and size', () => {
  it('prices corners and shots on target, over + under = 1', () => {
    for (const market of ['CRN_OU', 'SOT_OU']) {
      const over = raw.find((l) => l.market === market && l.side === 'over')!;
      const under = raw.find((l) => l.market === market && l.side === 'under' && l.line === over.line)!;
      expect(over.pApex + under.pApex).toBeCloseTo(1, 9);
    }
  });
  it('prices a full ladder (over 120 lines) with every probability in 0..1', () => {
    expect(raw.length).toBeGreaterThan(120);
    for (const l of raw) {
      expect(l.pApex).toBeGreaterThanOrEqual(0);
      expect(l.pApex).toBeLessThanOrEqual(1);
    }
  });
  it('higher corner lines are harder to beat', () => {
    const p = (line: number) => raw.find((l) => l.market === 'CRN_OU' && l.line === line && l.side === 'over')!.pApex;
    expect(p(7.5)).toBeGreaterThan(p(9.5));
    expect(p(9.5)).toBeGreaterThan(p(11.5));
  });
});

describe('blend, tiers and best line', () => {
  const consensus = new Map<string, Consensus>([
    [lineKey('OU', 2.5, 'over'), { market: 'OU', line: 2.5, side: 'over', pBookie: 0.7, bestOdds: 1.5, bestBook: 'BookA', medianOdds: 1.45, nBooks: 5 }],
  ]);
  const blended = blendLines(raw, consensus);

  it('P_final = 0.6 x APEX + 0.4 x bookie (hand check 0.6 x 0.8 + 0.4 x 0.7 = 0.76)', () => {
    const synthetic = [{ market: 'OU', line: 2.5, side: 'over', label: 'x', pApex: 0.8 }];
    const [l] = blendLines(synthetic, consensus);
    expect(l.pFinal).toBeCloseTo(0.76, 9);
    expect(l.breakEven).toBeCloseTo(1 / 1.5, 9);
    expect(l.odds).toBe(1.5);
  });
  it('a line the book does not price keeps P_apex and is labelled check odds', () => {
    const l = blended.find((x) => x.market === 'CRN_OU' && x.line === 9.5 && x.side === 'over')!;
    expect(l.pFinal).toBe(l.pApex);
    expect(l.odds).toBeNull();
    expect(l.labels).toContain('check odds');
  });
  it('tiers: 80% and up T1, 60 to 80 T2, below 60 tracked', () => {
    expect(tierOf(0.8)).toBe('T1');
    expect(tierOf(0.799)).toBe('T2');
    expect(tierOf(0.6)).toBe('T2');
    expect(tierOf(0.599)).toBe('TRACKED');
  });
  it('best-line eligibility: odds >= 1.25, or no price and not near-certain', () => {
    const base: LadderLine = { market: 'OU', line: 2.5, side: 'over', label: '', pApex: 0.8, pBookie: null, pFinal: 0.8, odds: 1.2, book: 'x', breakEven: 1 / 1.2, tier: 'T1', labels: [] };
    expect(isEligibleBest(base)).toBe(false);
    expect(isEligibleBest({ ...base, odds: 1.25 })).toBe(true);
    expect(isEligibleBest({ ...base, odds: null, pFinal: 0.95 })).toBe(false);
    expect(isEligibleBest({ ...base, odds: null, pFinal: 0.9 })).toBe(true);
  });
  it('pickBest prefers a priced line over a higher-probability unpriced one', () => {
    const { best } = pickBest(blended);
    expect(best!.odds).not.toBeNull(); // only OU 2.5 over is priced here
    expect(best!.market).toBe('OU');
  });
  it('a line with a price but no de-vigged bookie probability loses to a properly blended one', () => {
    const base: LadderLine = { market: 'OU', line: 2.5, side: 'over', label: 'a', pApex: 0.9, pBookie: null, pFinal: 0.9, odds: 1.4, book: 'x', breakEven: 0.714, tier: 'T1', labels: [] };
    const blendedLine: LadderLine = { ...base, market: 'BTTS', label: 'b', pApex: 0.82, pBookie: 0.78, pFinal: 0.8, odds: 1.3 };
    expect(pickBest([base, blendedLine]).best?.label).toBe('b');
    expect(pickBest([base]).best?.label).toBe('a'); // still used when nothing is blended
  });
  it('pickBest falls back to unpriced lines when nothing is priced, with 2 alternatives from other markets', () => {
    const { best, alternatives, top } = pickBest(raw.map((l) => ({ ...l, pBookie: null, pFinal: l.pApex, odds: null, book: null, breakEven: null, tier: tierOf(l.pApex), labels: ['check odds'] })));
    expect(best).not.toBeNull();
    expect(top.length).toBe(3);
    expect(alternatives.every((a) => a.market !== best!.market)).toBe(true);
  });
  it('derives double chance and draw-no-bet bookie probabilities from the 1X2 consensus', () => {
    const c = new Map<string, Consensus>([
      [lineKey('1X2', null, 'home'), { market: '1X2', line: null, side: 'home', pBookie: 0.5, bestOdds: 2, bestBook: 'b', medianOdds: 2, nBooks: 3 }],
      [lineKey('1X2', null, 'draw'), { market: '1X2', line: null, side: 'draw', pBookie: 0.25, bestOdds: 4, bestBook: 'b', medianOdds: 4, nBooks: 3 }],
      [lineKey('1X2', null, 'away'), { market: '1X2', line: null, side: 'away', pBookie: 0.25, bestOdds: 4, bestBook: 'b', medianOdds: 4, nBooks: 3 }],
    ]);
    const out = blendLines(raw, c);
    expect(out.find((l) => l.market === 'DC' && l.side === '1X')!.pBookie).toBeCloseTo(0.75, 9);
    expect(out.find((l) => l.market === 'DNB' && l.side === 'home')!.pBookie).toBeCloseTo(0.5 / 0.75, 9);
    expect(out.find((l) => l.market === 'DC' && l.side === '1X')!.odds).toBeNull();
  });
});

describe('soft factors and line movement', () => {
  it('shifts add up per stat and are capped at +/-12%', () => {
    const sf: SoftFactors = {
      home: [
        { factor: 'motivation', score: 3, evidence: '', stats: ['goals'] },
        { factor: 'morale', score: 3, evidence: '', stats: ['goals'] },
        { factor: 'tactical', score: 3, evidence: '', stats: ['goals', 'corners'] },
      ],
      away: [{ factor: 'injuries', score: -3, evidence: '', stats: ['goals'] }],
      volatility: { score: 1, evidence: '' },
    };
    const s = shiftsFromSoftFactors(sf);
    expect(s.home.goals).toBeCloseTo(0.12, 9); // 3 x 3 x 1.5% = 13.5% -> capped
    expect(s.home.corners).toBeCloseTo(0.045, 9); // 3 x 1.5%
    expect(s.away.goals).toBeCloseTo(-0.045, 9);
    expect(shiftsFromSoftFactors(null)).toEqual({ home: {}, away: {} });
  });
  it('a +12% shift lifts the lambda by exactly 12%', () => {
    const shifted = buildMatchModel({ homeRows: [], awayRows: [], baselines, shifts: { home: { goals: 0.12 }, away: {} } });
    expect(shifted.lambda.goals.home).toBeCloseTo(1.12, 9);
  });
  it('flags only a 5%+ lengthening on the popular side', () => {
    expect(detectLineMove(1.5, 1.6, 0.65)).toBe(true); // +6.7%, popular
    expect(detectLineMove(1.5, 1.54, 0.65)).toBe(false); // +2.7%
    expect(detectLineMove(2.5, 2.8, 0.38)).toBe(false); // not the popular side
    expect(detectLineMove(null, 1.6, 0.65)).toBe(false);
  });
});

describe('ladder: optional goal grid (used by the backtest)', () => {
  it('a custom grid drives every goals line; without it nothing changes', () => {
    const grid = Array.from({ length: 11 }, () => new Array(11).fill(0));
    grid[2][0] = 1; // the match always ends 2-0
    const custom = generateLadder(model, 'Arsenal', 'Chelsea', { goalGrid: grid });
    const get = (market: string, line: number | null, side: string) => custom.find((l) => l.market === market && l.line === line && l.side === side)!;
    expect(get('1X2', null, 'home').pApex).toBe(1);
    expect(get('OU', 1.5, 'over').pApex).toBe(1);
    expect(get('OU', 2.5, 'over').pApex).toBe(0);
    expect(get('BTTS', null, 'yes').pApex).toBe(0);
    const plain = generateLadder(model, 'Arsenal', 'Chelsea');
    expect(plain.map((l) => l.pApex)).toEqual(raw.map((l) => l.pApex));
  });
});
