// Votes and stake (docs: APEX v7 CONFLUENCE brief, items 4-5). Three independent +1 checks on
// the picked line, each worth one vote: the stats model agrees with the market, no trap tag
// fired for the match, and the Portugal-big-3 EDGE rule. Code only, Claude never sizes a stake.
import { config } from '../config';
import type { LadderLine } from './apex-types';

const BIG3 = [/benfica/i, /^(fc )?porto$/i, /sporting (cp|clube de portugal|lisbon)/i];
export const isBig3 = (name: string) => BIG3.some((r) => r.test(name.trim()));

// EDGE: Primeira Liga, a big-3 side that is the 1X2 favourite at average odds 1.20 to 1.45.
export function edgeVote(leagueCode: string, home: string, away: string, lines: LadderLine[]): boolean {
  if (leagueCode !== 'PPL') return false;
  const h = lines.find((l) => l.market === '1X2' && l.side === 'home');
  const a = lines.find((l) => l.market === '1X2' && l.side === 'away');
  if (h?.odds == null || a?.odds == null) return false;
  const homeIsFav = h.odds <= a.odds;
  const favTeam = homeIsFav ? home : away;
  const favOdds = homeIsFav ? h.odds : a.odds;
  return isBig3(favTeam) && favOdds >= config.v7.edgeOddsMin && favOdds <= config.v7.edgeOddsMax;
}

export interface VoteResult {
  votes: number; // 0..3
  modelGeMarket: boolean;
  noTrap: boolean;
  edge: boolean;
}

// `line` is the one Claude backed. Model >= market is checked on that exact line, since a
// different alternate line of the same match can disagree even when the headline one agrees.
export function computeVotes(line: LadderLine, trapTagsFound: string[], edge: boolean): VoteResult {
  const modelGeMarket = line.pBookie !== null && line.pApex >= line.pBookie;
  const noTrap = trapTagsFound.length === 0;
  const votes = Number(modelGeMarket) + Number(noTrap) + Number(edge);
  return { votes, modelGeMarket, noTrap, edge };
}

// 0 votes = 1 unit, 1 vote = 1.5, 2 or 3 votes = 2. 1 unit = config.v7.unitPct % of the bankroll.
export function stakeForVotes(votes: number): number {
  const units = votes <= 0 ? 1 : votes === 1 ? 1.5 : 2;
  return units * config.v7.unitPct;
}
