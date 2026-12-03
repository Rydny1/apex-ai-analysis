// Hand-checked numbers for the backtest maths (reviewer item 6): de-vig, ratings, Dixon-Coles,
// staking, calibration, settlement.
import { describe, expect, it } from 'vitest';
import { devigImpliedProbabilities } from '../../src/lib/engine/pipeline/devig';
import { calibration, calibrationVerdict, mulberry32, settle, simulate, blendP, type LineRec } from '../src/evaluate';
import { dixonColesGrid, expectedCounts, fitRatings, pickGoals } from '../src/ratings';
import type { Match } from '../src/data';
import { consensusFor } from '../src/odds';
import { lineKey } from '../../src/lib/data/odds';

const emptyPre = {
  b365: { h: null, d: null, a: null, o25: null, u25: null, ahLine: null, ahH: null, ahA: null },
  avg: { h: null, d: null, a: null, o25: null, u25: null, ahH: null, ahA: null },
  max: { h: null, d: null, a: null, o25: null, u25: null, ahH: null, ahA: null },
};
const emptyClose = { ps: { h: null, d: null, a: null, o25: null, u25: null, ahLine: null, ahH: null, ahA: null }, avg: { h: null, d: null, a: null } };

function match(over: Partial<Match>): Match {
  return {
    id: 'x',
    season: '2324',
    league: 'E0',
    hasTime: true,
    hthg: null,
    htag: null,
    hs: null,
    as: null,
    referee: null,
    home: 'A',
    away: 'B',
    kickoffMs: Date.UTC(2024, 0, 1, 15),
    availableAtMs: Date.UTC(2024, 0, 1, 18),
    hg: 1,
    ag: 0,
    hst: null,
    ast: null,
    hc: null,
    ac: null,
    pre: emptyPre,
    close: emptyClose,
    ...over,
  } as Match;
}

const PARAMS = { halfLifeDays: 180, priorWeight: 4, newTeamStrength: 0.12, iterations: 30 };

describe('de-vig (hand-checked)', () => {
  it('2.00 / 3.40 / 3.80: raw 0.5 + 0.29412 + 0.26316 = 1.05727, so 47.29% / 27.82% / 24.89%', () => {
    const p = devigImpliedProbabilities([2.0, 3.4, 3.8]);
    expect(p[0]).toBeCloseTo(47.29, 2);
    expect(p[1]).toBeCloseTo(27.82, 2);
    expect(p[2]).toBeCloseTo(24.89, 2);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9);
  });
  it('consensusFor takes the probability from the market average and the price from Bet365', () => {
    const m = match({ pre: { ...emptyPre, b365: { ...emptyPre.b365, h: 2.1, d: 3.3, a: 3.7 }, avg: { ...emptyPre.avg, h: 2.0, d: 3.4, a: 3.8 } } });
    const c = consensusFor(m).get(lineKey('1X2', null, 'home'))!;
    expect(c.pBookie).toBeCloseTo(0.4729, 4);
    expect(c.bestOdds).toBe(2.1);
  });
});

describe('Dixon-Coles grid (hand-checked)', () => {
  it('rho = 0 is independent Poisson: P(0,0) = e^-2.5 for lambdas 1.5 and 1.0', () => {
    expect(dixonColesGrid(1.5, 1.0, 0)[0][0]).toBeCloseTo(Math.exp(-2.5), 9);
  });
  it('rho = -0.1: P(0,0) is scaled by 1 + 1.5 * 1.0 * 0.1 = 1.15', () => {
    expect(dixonColesGrid(1.5, 1.0, -0.1)[0][0]).toBeCloseTo(Math.exp(-2.5) * 1.15, 9);
  });
  it('the correction moves probability around but keeps the total at 1', () => {
    const total = dixonColesGrid(1.4, 1.1, -0.08).flat().reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 6);
  });
});

describe('ratings fit', () => {
  it('recovers known ratings from simulated matches (seeded, so repeatable)', () => {
    const rand = mulberry32(42);
    const poisson = (l: number) => {
      const L = Math.exp(-l);
      let k = 0;
      let p = 1;
      do {
        k++;
        p *= rand();
      } while (p > L);
      return k - 1;
    };
    const teams = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
    const att: Record<string, number> = { T1: 1.4, T2: 1.2, T3: 1.0, T4: 1.0, T5: 0.8, T6: 0.6 };
    const def: Record<string, number> = { T1: 0.7, T2: 0.9, T3: 1.0, T4: 1.1, T5: 1.1, T6: 1.2 };
    const mu = 1.2;
    const h = 1.3;
    const ms: Match[] = [];
    let day = 0;
    for (let round = 0; round < 30; round++) {
      for (const a of teams) {
        for (const b of teams) {
          if (a === b) continue;
          day++;
          ms.push(match({ id: `m${day}`, home: a, away: b, kickoffMs: Date.UTC(2023, 0, 1) + day * 3600_000, hg: poisson(mu * h * att[a] * def[b]), ag: poisson(mu * att[b] * def[a]) }));
        }
      }
    }
    const f = fitRatings(ms, Date.UTC(2024, 0, 1), pickGoals, { ...PARAMS, halfLifeDays: 1e6, priorWeight: 0.5, iterations: 60 });
    expect(f.h).toBeGreaterThan(1.2);
    expect(f.h).toBeLessThan(1.4);
    expect(f.att.get('T1')!).toBeGreaterThan(f.att.get('T3')!);
    expect(f.att.get('T3')!).toBeGreaterThan(f.att.get('T6')!);
    expect(f.def.get('T1')!).toBeLessThan(f.def.get('T6')!);
    // the true mean attack is 1.0, so the normalised rating is close to the true value
    expect(f.att.get('T1')!).toBeGreaterThan(1.25);
    expect(f.att.get('T1')!).toBeLessThan(1.55);
    // an unseen team gets the promoted-team prior (attack 0.88, defence 1.12)
    const e = expectedCounts(f, 'T1', 'NEWBIE', PARAMS);
    expect(e.awayKnown).toBe(false);
    expect(e.homeKnown).toBe(true);
    expect(e.away).toBeCloseTo(f.mu * 0.88 * f.def.get('T1')!, 9);
  });
  it('older matches count less: a match one half-life old has half the weight', () => {
    const old = match({ id: 'o', kickoffMs: Date.UTC(2023, 0, 1), hg: 4, ag: 0 });
    const recent = match({ id: 'r', kickoffMs: Date.UTC(2023, 0, 1) + 100 * 86_400_000, hg: 0, ag: 0 });
    const asOf = Date.UTC(2023, 0, 1) + 100 * 86_400_000;
    const f = fitRatings([old, recent], asOf, pickGoals, { ...PARAMS, halfLifeDays: 100, priorWeight: 0.0001, iterations: 40 });
    expect(f.totalWeight).toBeCloseTo(0.5 + 1, 9);
  });
  it('a match from the future is ignored', () => {
    const future = match({ id: 'f', kickoffMs: Date.UTC(2024, 5, 1), hg: 9, ag: 9 });
    const f = fitRatings([future], Date.UTC(2024, 0, 1), pickGoals, PARAMS);
    expect(f.matches).toBe(0);
  });
});

describe('settlement of corner and shot lines', () => {
  const m = match({ hc: 7, ac: 4, hst: 6, ast: 2 });
  it('over / under, team totals, who wins', () => {
    expect(settle(m, { market: 'CRN_OU', line: 10.5, side: 'over' })).toBe('win');
    expect(settle(m, { market: 'CRN_OU', line: 11.5, side: 'over' })).toBe('loss');
    expect(settle(m, { market: 'CRN_TT_HOME', line: 6.5, side: 'over' })).toBe('win');
    expect(settle(m, { market: 'CRN_TT_AWAY', line: 4.5, side: 'under' })).toBe('win');
    expect(settle(m, { market: 'CRN_WIN', line: null, side: 'home' })).toBe('win');
    expect(settle(m, { market: 'SOT_OU', line: 7.5, side: 'over' })).toBe('win');
  });
  it('a tie in "who wins" is not a win for either side', () => {
    const tie = match({ hc: 5, ac: 5 });
    expect(settle(tie, { market: 'CRN_WIN', line: null, side: 'home' })).toBe('loss');
    expect(settle(tie, { market: 'CRN_WIN', line: null, side: 'away' })).toBe('loss');
  });
  it('missing counts are never guessed', () => {
    expect(settle(match({}), { market: 'CRN_OU', line: 9.5, side: 'over' })).toBeNull();
  });
});

function rec(odds: number, outcome: 'win' | 'loss' | 'push', day: number, p = 0.7): LineRec {
  return { match: match({ id: `d${day}_${odds}_${outcome}`, kickoffMs: Date.UTC(2024, 0, day, 15) }), market: '1X2', line: null, side: 'home', label: 'x', group: 'Match result', p, pApex: p, pBookie: p, odds, outcome };
}

describe('staking (hand-checked)', () => {
  it('flat 2%: win at 2.0 (+2), loss (-2), win at 1.5 (+1) = +1 on 100 = +1%', () => {
    const r = simulate([rec(2.0, 'win', 1), rec(1.8, 'loss', 2), rec(1.5, 'win', 3)], 'flat');
    expect(r.profit).toBeCloseTo(1, 9);
    expect(r.growthPct).toBeCloseTo(1, 9);
    expect(r.wins).toBe(2);
    expect(r.losses).toBe(1);
    expect(r.roiPct).toBeCloseTo((1 / 6) * 100, 9);
  });
  it('a push returns the stake and is not a loss', () => {
    const r = simulate([rec(2.0, 'push', 1)], 'flat');
    expect(r.profit).toBe(0);
    expect(r.pushes).toBe(1);
  });
  it('quarter Kelly is capped at 2% of the current bankroll', () => {
    // p 0.6 at 2.0: full Kelly 20%, quarter 5%, cap 2% -> stake 2 on 100, win = +2
    expect(simulate([rec(2.0, 'win', 1, 0.6)], 'kelly').profit).toBeCloseTo(2, 9);
  });
  it('quarter Kelly below the cap: p 0.52 at 2.0 gives f = 0.25 * 0.04 = 1%', () => {
    expect(simulate([rec(2.0, 'win', 1, 0.52)], 'kelly').profit).toBeCloseTo(1, 9);
  });
  it('no edge, no Kelly bet', () => {
    expect(simulate([rec(1.5, 'win', 1, 0.5)], 'kelly').profit).toBe(0);
  });
  it('longest losing run and worst drop from a high point', () => {
    const r = simulate([rec(2, 'win', 1), rec(2, 'loss', 2), rec(2, 'loss', 3), rec(2, 'loss', 4), rec(2, 'win', 5)], 'flat');
    expect(r.longestLosingRun).toBe(3);
    // 100 -> 102 (peak) -> 100 -> 98 -> 96: a drop of 6 from 102
    expect(r.maxDrawdownPct).toBeCloseTo((6 / 102) * 100, 6);
  });
});

describe('bust handling', () => {
  it('flat 2% stops at zero, but hit rate and ROI still count every bet', () => {
    const bets = Array.from({ length: 70 }, (_, i) => rec(2.0, i < 5 ? 'win' : 'loss', 1 + i));
    const r = simulate(bets, 'flat');
    expect(r.busted).toBe(true);
    expect(r.finalBankroll).toBeCloseTo(0, 9);
    expect(r.growthPct).toBeCloseTo(-100, 6);
    expect(r.n).toBe(70);
    expect(r.wins + r.losses).toBe(70);
    // nominal profit: 5 wins of +2, 65 losses of -2 = -120 on 140 staked
    expect(r.profit).toBeCloseTo(-120, 9);
    expect(r.roiPct).toBeCloseTo((-120 / 140) * 100, 6);
  });
});

describe('calibration (hand-checked)', () => {
  it('100 items at 65% where 70 hit: one band, actual 70, gap +5, fails the 3 point test', () => {
    const bands = calibration(Array.from({ length: 100 }, (_, i) => ({ p: 0.65, hit: i < 70 })));
    const b = bands.find((x) => x.n === 100)!;
    expect(b.label).toBe('60-70%');
    expect(b.actual).toBeCloseTo(70, 9);
    expect(b.predicted).toBeCloseTo(65, 9);
    expect(b.gap).toBeCloseTo(5, 9);
    expect(calibrationVerdict(bands).pass).toBe(false);
  });
  it('99 items is too few to judge, and no judged band cannot pass', () => {
    const verdict = calibrationVerdict(calibration(Array.from({ length: 99 }, () => ({ p: 0.65, hit: true }))));
    expect(verdict.pass).toBe(false);
    expect(verdict.testedBands).toBe(0);
  });
  it('within 3 points passes', () => {
    expect(calibrationVerdict(calibration(Array.from({ length: 200 }, (_, i) => ({ p: 0.75, hit: i < 148 })))).pass).toBe(true);
  });
});

describe('blending', () => {
  it('linear: 0.6 * 0.70 + 0.4 * 0.60 = 0.66', () => expect(blendP(0.7, 0.6, 0.6, 'linear')).toBeCloseTo(0.66, 9));
  it('weight 0 is exactly the bookie, weight 1 exactly APEX', () => {
    expect(blendP(0.7, 0.6, 0, 'logit')).toBeCloseTo(0.6, 6);
    expect(blendP(0.7, 0.6, 1, 'logit')).toBeCloseTo(0.7, 6);
  });
  it('no bookie probability: APEX only', () => expect(blendP(0.7, null, 0.3, 'linear')).toBe(0.7));
});

describe('seeded randomness', () => {
  it('same seed, same numbers', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

import { devigWith } from '../src/devig';
import { proxyMultipliers, NO_PROXIES } from '../src/model';

describe('de-vig methods', () => {
  const odds = [1.5, 3.0, 6.0]; // raw 0.6667 + 0.3333 + 0.1667 = 1.1667
  it('proportional: 0.6667 / 1.1667 = 57.14%', () => expect(devigWith(odds, 'proportional')[0]).toBeCloseTo(0.5714, 4));
  it('every method sums to 1', () => {
    for (const m of ['proportional', 'power', 'shin'] as const) expect(devigWith(odds, m).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });
  it('power and Shin give the favourite more and the long shot less than proportional', () => {
    const prop = devigWith(odds, 'proportional');
    for (const m of ['power', 'shin'] as const) {
      const p = devigWith(odds, m);
      expect(p[0]).toBeGreaterThan(prop[0]);
      expect(p[2]).toBeLessThan(prop[2]);
    }
  });
  it('power: the answer satisfies sum(r^k) = 1 for one k', () => {
    const p = devigWith([2.0, 2.0], 'power');
    expect(p[0]).toBeCloseTo(0.5, 9);
  });
  it('no margin, nothing to remove', () => expect(devigWith([2, 4, 4], 'shin')[0]).toBeCloseTo(0.5, 9));
});

describe('price source never changes a probability', () => {
  it('b365 and best price give the same bookie probabilities, only the price differs', () => {
    const m = match({ pre: { ...emptyPre, b365: { ...emptyPre.b365, h: 2.1, d: 3.3, a: 3.7 }, avg: { ...emptyPre.avg, h: 2.0, d: 3.4, a: 3.8 }, max: { ...emptyPre.max, h: 2.2, d: 3.5, a: 3.9 } } });
    const a = consensusFor(m, 'b365').get(lineKey('1X2', null, 'home'))!;
    const b = consensusFor(m, 'max').get(lineKey('1X2', null, 'home'))!;
    expect(a.pBookie).toBe(b.pBookie);
    expect(a.bestOdds).toBe(2.1);
    expect(b.bestOdds).toBe(2.2);
  });
});

describe('proxies', () => {
  it('all off is exactly neutral', () => {
    const m = match({});
    expect(proxyMultipliers(NO_PROXIES, m, [], m.kickoffMs).goals).toEqual({ home: 1, away: 1 });
  });
  it('referee corners: a referee whose matches have double the corners lifts both corner expectations', () => {
    const mk = (i: number, ref: string, c: number) => match({ id: `r${i}`, kickoffMs: Date.UTC(2023, 8, i + 1), home: 'A' + i, away: 'B' + i, hc: c, ac: c, referee: ref });
    const hist = [...Array.from({ length: 20 }, (_, i) => mk(i, 'Busy', 10)), ...Array.from({ length: 20 }, (_, i) => mk(i + 20, 'Other', 5))];
    const target = match({ referee: 'Busy', kickoffMs: Date.UTC(2024, 0, 1) });
    const f = proxyMultipliers({ ...NO_PROXIES, refereeCorners: 1 }, target, hist, target.kickoffMs).corners;
    // league mean total 15, Busy 20: rel 1.333, shrunk with 20/(20+10): 1 + 0.333 * 0.667 = 1.222
    expect(f.home).toBeCloseTo(1.2222, 3);
    expect(f.away).toBeCloseTo(1.2222, 3);
  });
  it('a referee with no history changes nothing', () => {
    const target = match({ referee: 'New', kickoffMs: Date.UTC(2024, 0, 1) });
    expect(proxyMultipliers({ ...NO_PROXIES, refereeCorners: 1 }, target, [match({ hc: 5, ac: 5, referee: 'X' })], target.kickoffMs).corners).toEqual({ home: 1, away: 1 });
  });
});
