// S6 (v6): tiers, the one pick per match, EDGE, stakes. Pure code, unit tested.
//   T1 = fair chance 80% or more, T2 = 70% to 80%. A pick is the most likely line of the match
//   whose chance is 70%+ and that pays at least 1.20 on average.
//   CHANGED 2026-12-08: rule A also demanded chance x average price above 1. That asks the average
//   bookmaker price to beat the fair price, but the fair price is built from the same prices and every
//   bookmaker keeps a 5 to 7% margin, so it almost never held: runs of 37 matches gave 0 picks. The value
//   test is gone from the pick rule. Whether the price covers the risk stays visible on every card as
//   the gap between the chance and the break-even, and the pick is labelled "no edge, no stake".
//   T1/T2 carry NO stake. The one EDGE: Portugal big 3 as 1X2 favourites at average odds of 1.45 or less.
import { config } from '../../config';
import type { V6Line } from './consensus';

export type Tier = 'T1' | 'T2' | 'TRACKED';
export type PickKind = 'EDGE' | 'T1' | 'T2' | 'INFO';

export interface PricedLine extends V6Line {
  label: string;
  breakEven: number; // 1 / average price
  tier: Tier;
  gap: number; // chance minus break-even, in points of chance (0..1)
}

export const tierOf = (p: number): Tier => (p >= config.v6.tierT1 ? 'T1' : p >= config.v6.tierT2 ? 'T2' : 'TRACKED');
export const isQuarterLine = (line: number | null): boolean => line !== null && Math.abs((line * 4) % 2) === 1;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function labelOf(l: V6Line, home: string, away: string): string {
  if (l.market === '1X2') return l.side === 'home' ? `${home} to win` : l.side === 'away' ? `${away} to win` : 'Draw';
  if (l.market === 'OU') return `${l.side === 'over' ? 'Over' : 'Under'} ${l.line} goals`;
  return `${l.side === 'home' ? home : away} ${signed(l.line ?? 0)}`;
}

export function decorate(lines: V6Line[], home: string, away: string): PricedLine[] {
  return lines.map((l) => ({ ...l, label: labelOf(l, home, away), breakEven: 1 / l.avgOdds, tier: tierOf(l.p), gap: l.p - 1 / l.avgOdds }));
}

// Rule A: the most likely line with chance 70%+ that pays at least pickMinOdds. Quarter-line handicaps
// are out (a half-win is not a hit), and totals only count at 2.5, the line the backtests were run on.
export function ruleAPick(lines: PricedLine[]): PricedLine | null {
  const ok = lines
    .filter((l) => l.p >= config.v6.tierT2 && l.avgOdds >= config.v6.pickMinOdds)
    .filter((l) => !(l.market === 'AH' && isQuarterLine(l.line)))
    .filter((l) => !(l.market === 'OU' && l.line !== 2.5))
    .filter((l) => !(l.market === '1X2' && l.side === 'draw'));
  return ok.sort((a, b) => b.p - a.p)[0] ?? null;
}

const BIG3 = [/benfica/i, /^(fc )?porto$/i, /sporting (cp|clube de portugal|lisbon)/i];
export const isBig3 = (name: string) => BIG3.some((r) => r.test(name.trim()));

// EDGE: Primeira Liga, a big 3 side that is the 1X2 favourite at average odds of 1.45 or less.
export function edgeLine(leagueCode: string, home: string, away: string, lines: PricedLine[]): PricedLine | null {
  if (leagueCode !== 'PPL') return null;
  const h = lines.find((l) => l.market === '1X2' && l.side === 'home');
  const a = lines.find((l) => l.market === '1X2' && l.side === 'away');
  if (!h || !a) return null;
  const fav = h.avgOdds <= a.avgOdds ? h : a;
  const team = fav === h ? home : away;
  return isBig3(team) && fav.avgOdds <= config.v6.edgeMaxOdds ? fav : null;
}

export interface MatchPick {
  line: PricedLine;
  kind: PickKind;
  stakePct: number; // percent of the bankroll; 0 = no stake
}

// One pick per match: the EDGE line if there is one, else the rule A pick. T1/T2 carry no stake.
export function pickForMatch(leagueCode: string, home: string, away: string, lines: PricedLine[]): MatchPick | null {
  const edge = edgeLine(leagueCode, home, away, lines);
  if (edge) return { line: edge, kind: 'EDGE', stakePct: config.v6.edgeStakePct };
  const a = ruleAPick(lines);
  if (!a) return null;
  return { line: a, kind: a.tier === 'T1' ? 'T1' : 'T2', stakePct: 0 };
}

// When too few matches clear the bar, show the most likely priced line of the best matches anyway,
// plainly labelled information. Never staked.
export function infoLine(lines: PricedLine[]): PricedLine | null {
  const ok = lines
    .filter((l) => !(l.market === 'AH' && isQuarterLine(l.line)))
    .filter((l) => !(l.market === 'OU' && l.line !== 2.5))
    .filter((l) => !(l.market === '1X2' && l.side === 'draw'))
    .filter((l) => l.avgOdds >= 1.2);
  return ok.sort((a, b) => b.p - a.p)[0] ?? null;
}
