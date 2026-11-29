// Rule-made verdicts (no AI). Kept apart from run.ts so it can be unit tested.
import type { LadderLine, Verdict } from './apex-types';

// Matches below the Claude top 10: BET if the best line is T1 and the match carries no
// volatility label, else SKIP. One deliberate tightening of the spec rule: a T1 line with no
// bookmaker price is a SKIP here ("no price"), because an unpriced 90% line such as Over 0.5
// goals has no value to measure and would otherwise flood the BET list.
export function autoVerdict(r: { best: LadderLine | null; labels: string[] }): Verdict {
  const best = r.best;
  const volatile = r.labels.includes('volatile');
  const priced = !!best && best.odds !== null;
  const bet = !!best && best.tier === 'T1' && !volatile && priced;
  const why = !best ? 'no eligible line' : volatile ? 'volatile match (derby, new manager, rotation or a decider)' : best.tier !== 'T1' ? 'best line is below 80%' : !priced ? 'no bookmaker price to check value against' : '';
  return {
    verdict: bet ? 'BET' : 'SKIP',
    stake: bet ? 0.5 : 0,
    reasons: bet && best ? [`Final probability ${(best.pFinal * 100).toFixed(1)}% is T1 (80% or more)`, `Break-even ${((best.breakEven ?? 0) * 100).toFixed(1)}% at odds ${best.odds?.toFixed(2)}`, 'Auto verdict: no Claude review for this match'] : ['Auto verdict by rule', why, 'No Claude review for this match'],
    caseAgainst: 'Rule-made call: no AI read of the risks for this match.',
    confidence: 0,
    skipReason: bet ? null : `Auto verdict: ${why}`,
    lineIndex: 0,
    source: 'code',
  };
}
