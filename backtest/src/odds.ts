// Turns the bookmaker prices in one Football-Data row into the engine's Consensus map, so the real
// engine function blendLines() does the blending. Pre-match prices only: closing prices never go in.
//
//   probability (pBookie) = de-vigged MARKET AVERAGE pre-match odds (falls back to Bet365)
//   price you can bet     = Bet365 pre-match odds (falls back to the market average)
//
// Markets with a price in the files: 1X2, over/under 2.5, and the Asian handicap main line
// (whole and half lines; quarter lines are skipped). Everything else has no price here.
import type { Consensus } from '../../src/lib/data/odds';
import { lineKey } from '../../src/lib/data/odds';
import { devigWith, type DevigMethod } from './devig';
import type { Match } from './data';

type Triple = [number | null, number | null, number | null];

const allPresent = (xs: (number | null)[]): xs is number[] => xs.every((x) => x !== null);

function devig(odds: (number | null)[], method: DevigMethod = 'proportional'): number[] | null {
  if (!allPresent(odds)) return null;
  return devigWith(odds, method);
}

function put(map: Map<string, Consensus>, market: string, line: number | null, side: string, pBookie: number | null, price: number | null) {
  if (price === null) return;
  map.set(lineKey(market, line, side), { market, line, side, pBookie, bestOdds: price, bestBook: 'b365', medianOdds: price, nBooks: 1 });
}

function addGroup(map: Map<string, Consensus>, entries: { market: string; line: number | null; side: string }[], avg: (number | null)[], b365: (number | null)[], best?: (number | null)[], method: DevigMethod = 'proportional') {
  const p = devig(avg, method) ?? devig(b365, method);
  if (p === null) return;
  // the price is Bet365's by default; with `best` it is the best price across bookmakers (the probability is the same)
  entries.forEach((e, i) => put(map, e.market, e.line, e.side, p[i], (best ? best[i] : null) ?? b365[i] ?? avg[i]));
}

export function consensusFor(m: Match, price: 'b365' | 'max' = 'b365', method: DevigMethod = 'proportional'): Map<string, Consensus> {
  const map = new Map<string, Consensus>();
  const { b365, avg, max } = m.pre;
  const best = price === 'max';
  addGroup(map, [{ market: '1X2', line: null, side: 'home' }, { market: '1X2', line: null, side: 'draw' }, { market: '1X2', line: null, side: 'away' }], [avg.h, avg.d, avg.a] as Triple, [b365.h, b365.d, b365.a] as Triple, best ? [max.h, max.d, max.a] : undefined, method);
  addGroup(map, [{ market: 'OU', line: 2.5, side: 'over' }, { market: 'OU', line: 2.5, side: 'under' }], [avg.o25, avg.u25], [b365.o25, b365.u25], best ? [max.o25, max.u25] : undefined, method);
  const L = b365.ahLine;
  if (L !== null && (L * 2) % 1 === 0) {
    if (L === 0) {
      addGroup(map, [{ market: 'DNB', line: null, side: 'home' }, { market: 'DNB', line: null, side: 'away' }], [avg.ahH, avg.ahA], [b365.ahH, b365.ahA], best ? [max.ahH, max.ahA] : undefined, method);
    } else {
      addGroup(map, [{ market: 'AH', line: L, side: 'home' }, { market: 'AH', line: -L, side: 'away' }], [avg.ahH, avg.ahA], [b365.ahH, b365.ahA], best ? [max.ahH, max.ahA] : undefined, method);
    }
  }
  return map;
}

/** De-vigged Pinnacle CLOSING probabilities, for the benchmark only. Keyed like the engine lines. */
export function pinnacleClosing(m: Match): Map<string, { p: number; odds: number }> {
  const out = new Map<string, { p: number; odds: number }>();
  const c = m.close.ps;
  const add = (market: string, line: number | null, sides: string[], odds: (number | null)[], lines?: (number | null)[]) => {
    const p = devig(odds);
    if (p === null) return;
    sides.forEach((s, i) => out.set(lineKey(market, lines ? lines[i] : line, s), { p: p[i], odds: odds[i] as number }));
  };
  add('1X2', null, ['home', 'draw', 'away'], [c.h, c.d, c.a]);
  add('OU', 2.5, ['over', 'under'], [c.o25, c.u25]);
  // the closing handicap line can differ from the pre-match one; it is keyed by its own line
  if (c.ahLine !== null && (c.ahLine * 2) % 1 === 0) {
    if (c.ahLine === 0) add('DNB', null, ['home', 'away'], [c.ahH, c.ahA]); // AH 0 is draw no bet
    else add('AH', null, ['home', 'away'], [c.ahH, c.ahA], [c.ahLine, -c.ahLine]);
  }
  return out;
}
