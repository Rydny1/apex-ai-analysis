// S6 Market ladder. Pure code. From the S4 distributions it prices EVERY line the
// spec lists, blends with the bookie where a price exists, tiers each line and picks
// the best one per match. Because every goals line is a sum over one score grid,
// the lines can never contradict each other.
import { config } from '../config';
import type { Consensus } from '../data/odds';
import { lineKey } from '../data/odds';
import type { LadderLine, StatKey } from './apex-types';
import { compare, convolve, negBinPmfArray, poissonPmfArray, probOver, probUnder } from './pipeline/negbin';
import { gridProbability, scoreGrid } from './pipeline/poisson';
import { breakEven } from './pipeline/devig';
import { tierOf } from './pipeline/tiering';
import type { MatchModel } from './stat-model';

export interface RawLine {
  market: string;
  line: number | null;
  side: string;
  label: string;
  pApex: number;
}

const clamp01 = (p: number) => Math.min(1, Math.max(0, p));
const fmtLine = (n: number) => (n > 0 ? `+${n}` : `${n}`);

// Spec ranges. The sot ranges the spec leaves open use sensible bands around
// the typical mean so no line is trivially certain.
const STAT_LINES: Record<Exclude<StatKey, 'goals'>, { id: string; name: string; match: number[]; team: number[]; win: boolean }> = {
  corners: { id: 'CRN', name: 'corners', match: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5], team: [2.5, 3.5, 4.5, 5.5, 6.5, 7.5], win: true },
  sot: { id: 'SOT', name: 'shots on target', match: [5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5], team: [2.5, 3.5, 4.5, 5.5, 6.5, 7.5], win: true },
};

// `opts.goalGrid` lets a caller supply its own 11x11 score grid (home goals x away goals) instead of the
// independent-Poisson one, for example with the Dixon-Coles low-score correction. Added for the backtest
// (docs/BACKTEST_SPEC.md); the live run never passes it, so live behaviour is unchanged.
export function generateLadder(model: MatchModel, homeName: string, awayName: string, opts: { goalGrid?: number[][] } = {}): RawLine[] {
  const lines: RawLine[] = [];
  const add = (market: string, line: number | null, side: string, label: string, p: number) => lines.push({ market, line, side, label, pApex: clamp01(p) });

  // ---- goals: one score grid ----
  const grid = opts.goalGrid ?? scoreGrid(model.lambda.goals.home, model.lambda.goals.away, 10);
  const P = (pred: (h: number, a: number) => boolean) => gridProbability(grid, pred);

  const pHome = P((h, a) => h > a);
  const pDraw = P((h, a) => h === a);
  const pAway = P((h, a) => h < a);
  add('1X2', null, 'home', `${homeName} to win`, pHome);
  add('1X2', null, 'draw', 'Draw', pDraw);
  add('1X2', null, 'away', `${awayName} to win`, pAway);

  add('DC', null, '1X', `${homeName} or draw`, pHome + pDraw);
  add('DC', null, 'X2', `${awayName} or draw`, pAway + pDraw);
  add('DC', null, '12', `${homeName} or ${awayName} (no draw)`, pHome + pAway);

  if (1 - pDraw > 0) {
    add('DNB', null, 'home', `${homeName} draw no bet`, pHome / (1 - pDraw));
    add('DNB', null, 'away', `${awayName} draw no bet`, pAway / (1 - pDraw));
  }

  // Asian handicap. Whole-number lines can push (stake back), so the probability
  // is win / (win + loss), i.e. the win rate on the bets that actually settle.
  // Handicap 0 pushes on a draw exactly like draw no bet, so it is labelled that way.
  for (const h of [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]) {
    for (const side of ['home', 'away'] as const) {
      const handicap = side === 'home' ? h : -h;
      const win = P((hg, ag) => (side === 'home' ? hg + handicap > ag : ag + handicap > hg));
      const push = P((hg, ag) => (side === 'home' ? hg + handicap === ag : ag + handicap === hg));
      const p = push > 0 ? win / Math.max(1e-9, 1 - push) : win;
      const team = side === 'home' ? homeName : awayName;
      const label = handicap === 0 ? `${team} draw no bet` : `${team} ${fmtLine(handicap)}${push > 0 ? ' (push refunds)' : ''}`;
      add('AH', handicap, side, label, p);
    }
  }

  add('WIN_O15', null, 'home', `${homeName} to win and over 1.5 goals`, P((h, a) => h > a && h + a >= 2));
  add('WIN_O15', null, 'away', `${awayName} to win and over 1.5 goals`, P((h, a) => a > h && h + a >= 2));
  add('WIN_BTTS', null, 'home', `${homeName} to win and both teams score`, P((h, a) => h > a && a >= 1));
  add('WIN_BTTS', null, 'away', `${awayName} to win and both teams score`, P((h, a) => a > h && h >= 1));

  const totalGoals = new Array(21).fill(0);
  const homeGoals = new Array(11).fill(0);
  const awayGoals = new Array(11).fill(0);
  for (let h = 0; h < grid.length; h++) {
    for (let a = 0; a < grid[h].length; a++) {
      totalGoals[h + a] += grid[h][a];
      homeGoals[h] += grid[h][a];
      awayGoals[a] += grid[h][a];
    }
  }
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5]) {
    add('OU', line, 'over', `Over ${line} goals`, probOver(totalGoals, line));
    add('OU', line, 'under', `Under ${line} goals`, probUnder(totalGoals, line));
  }
  for (const line of [0.5, 1.5, 2.5]) {
    add('TT_HOME', line, 'over', `${homeName} over ${line} goals`, probOver(homeGoals, line));
    add('TT_HOME', line, 'under', `${homeName} under ${line} goals`, probUnder(homeGoals, line));
    add('TT_AWAY', line, 'over', `${awayName} over ${line} goals`, probOver(awayGoals, line));
    add('TT_AWAY', line, 'under', `${awayName} under ${line} goals`, probUnder(awayGoals, line));
  }
  const btts = P((h, a) => h >= 1 && a >= 1);
  add('BTTS', null, 'yes', 'Both teams to score', btts);
  add('BTTS', null, 'no', 'Both teams not to score', 1 - btts);

  // ---- corners, shots on target: negative binomials ----
  for (const stat of ['corners', 'sot'] as const) {
    const cfg = STAT_LINES[stat];
    const homePmf = negBinPmfArray(model.lambda[stat].home, model.phi[stat]);
    const awayPmf = negBinPmfArray(model.lambda[stat].away, model.phi[stat]);
    const totalPmf = convolve(homePmf, awayPmf);

    for (const line of cfg.match) {
      add(`${cfg.id}_OU`, line, 'over', `Over ${line} ${cfg.name}`, probOver(totalPmf, line));
      add(`${cfg.id}_OU`, line, 'under', `Under ${line} ${cfg.name}`, probUnder(totalPmf, line));
    }
    for (const line of cfg.team) {
      add(`${cfg.id}_TT_HOME`, line, 'over', `${homeName} over ${line} ${cfg.name}`, probOver(homePmf, line));
      add(`${cfg.id}_TT_HOME`, line, 'under', `${homeName} under ${line} ${cfg.name}`, probUnder(homePmf, line));
      add(`${cfg.id}_TT_AWAY`, line, 'over', `${awayName} over ${line} ${cfg.name}`, probOver(awayPmf, line));
      add(`${cfg.id}_TT_AWAY`, line, 'under', `${awayName} under ${line} ${cfg.name}`, probUnder(awayPmf, line));
    }
    if (cfg.win) {
      const { xWins, yWins } = compare(homePmf, awayPmf);
      add(`${cfg.id}_WIN`, null, 'home', `${homeName} most ${cfg.name}`, xWins);
      add(`${cfg.id}_WIN`, null, 'away', `${awayName} most ${cfg.name}`, yWins);
    }
  }
  return lines;
}

// ---- blending with the bookie --------------------------------------------------------

function blendWeight(market: string): number {
  return config.engine.blendWeight[market] ?? config.engine.blendWeight.default;
}

// P_final = w * P_apex + (1 - w) * P_bookie. With no bookie probability, P_final is
// just P_apex. Double chance and draw-no-bet get a bookie probability derived from
// the 1X2 consensus when the book does not quote them directly (no price then:
// those lines are labelled "check odds").
export function blendLines(raw: RawLine[], consensus: Map<string, Consensus>): LadderLine[] {
  const get = (market: string, line: number | null, side: string) => consensus.get(lineKey(market, line, side));
  const h = get('1X2', null, 'home')?.pBookie ?? null;
  const d = get('1X2', null, 'draw')?.pBookie ?? null;
  const a = get('1X2', null, 'away')?.pBookie ?? null;
  const have1x2 = h !== null && d !== null && a !== null;

  return raw.map((r) => {
    const c = get(r.market, r.line, r.side);
    let pBookie = c?.pBookie ?? null;
    if (pBookie === null && have1x2) {
      if (r.market === 'DC') pBookie = r.side === '1X' ? h! + d! : r.side === 'X2' ? a! + d! : h! + a!;
      else if (r.market === 'DNB') pBookie = r.side === 'home' ? h! / (h! + a!) : a! / (h! + a!);
    }
    const w = blendWeight(r.market);
    const pFinal = pBookie === null ? r.pApex : w * r.pApex + (1 - w) * pBookie;
    const odds = c ? c.bestOdds : null;
    const labels: string[] = [];
    if (odds === null) labels.push('check odds');
    return {
      market: r.market,
      line: r.line,
      side: r.side,
      label: r.label,
      pApex: r.pApex,
      pBookie,
      pFinal,
      odds,
      book: c ? c.bestBook : null,
      breakEven: odds === null ? null : breakEven(odds),
      tier: tierOf(pFinal),
      labels,
    };
  });
}

// ---- best line + alternatives -----------------------------------------------------------

export function isEligibleBest(line: LadderLine): boolean {
  if (line.odds !== null) return line.odds >= config.engine.bestLineMinOdds;
  // no odds: allowed ("check odds"), but a near-certain line has a worthless fair
  // price (Over 0.5 goals at 96%) and is never the headline
  return line.pFinal <= config.engine.noOddsMaxP;
}

export function pickBest(lines: LadderLine[]): { best: LadderLine | null; alternatives: LadderLine[]; top: LadderLine[] } {
  const all = lines.filter(isEligibleBest);
  // Preference order: a line with a price AND a de-vigged bookie probability (a real blend), then a
  // line with a price only (APEX probability alone), then an unpriced one ("check odds").
  const blended = all.filter((l) => l.odds !== null && l.pBookie !== null);
  const priced = all.filter((l) => l.odds !== null);
  const eligible = (blended.length > 0 ? blended : priced.length > 0 ? priced : all).sort((x, y) => y.pFinal - x.pFinal);
  if (eligible.length === 0) return { best: null, alternatives: [], top: [] };
  const best = eligible[0];
  const alternatives: LadderLine[] = [];
  const usedMarkets = new Set([best.market]);
  // prefer alternatives from other markets, so the 3 lines are 3 different bets
  for (const l of eligible.slice(1)) {
    if (alternatives.length >= 2) break;
    if (!usedMarkets.has(l.market)) {
      alternatives.push(l);
      usedMarkets.add(l.market);
    }
  }
  for (const l of eligible.slice(1)) {
    if (alternatives.length >= 2) break;
    if (!alternatives.includes(l)) alternatives.push(l);
  }
  return { best, alternatives, top: [best, ...alternatives] };
}

// ---- line movement ----------------------------------------------------------------------

// Flags odds that drifted 5%+ against the popular side since the last snapshot
// (the book rebalancing). Info only, never a filter.
export function detectLineMove(previousOdds: number | null, currentOdds: number | null, pBookie: number | null): boolean {
  if (previousOdds === null || currentOdds === null || pBookie === null) return false;
  const popular = pBookie >= 0.5;
  const driftPct = (currentOdds / previousOdds - 1) * 100;
  return popular && driftPct >= config.engine.lineMoveFlagPct;
}

export { poissonPmfArray };
