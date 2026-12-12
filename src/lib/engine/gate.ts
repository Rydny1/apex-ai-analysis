// The v7 market gate (docs: APEX v7 CONFLUENCE brief, item 1). A line is eligible only if the
// de-vigged market consensus chance is 65%+ and the average odds are 1.25 to 1.60. Draws are
// excluded. Applied right after S2 odds, before research and before Claude.
import { config } from '../config';
import type { LadderLine } from './apex-types';

export function isGated(line: LadderLine): boolean {
  if (line.side === 'draw') return false;
  if (line.pBookie === null || line.odds === null) return false;
  if (line.pBookie < config.v7.gate.minMarketChance) return false;
  return line.odds >= config.v7.gate.minOdds && line.odds <= config.v7.gate.maxOdds;
}

export function gatedLines(lines: LadderLine[]): LadderLine[] {
  return lines.filter(isGated);
}

// The gated line with the highest market chance - what a match is ranked by for the shortlist.
export function gateBest(lines: LadderLine[]): LadderLine | null {
  const gated = gatedLines(lines);
  if (gated.length === 0) return null;
  return gated.reduce((best, l) => (l.pBookie! > best.pBookie! ? l : best));
}

// Shortlist order: highest market chance first. A match with no gated line sorts last and
// never enters the shortlist (the caller filters those out before calling this).
export function byMarketChance(a: { gateBest: LadderLine | null }, b: { gateBest: LadderLine | null }): number {
  return (b.gateBest?.pBookie ?? 0) - (a.gateBest?.pBookie ?? 0);
}
