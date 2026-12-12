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

// Match order for the paid stages (research slots, Claude verdict slots): a match whose best
// line has a bookmaker price comes before one whose best line has none, then best final
// probability first. Without this, a league the odds API does not cover (all unpriced, ~90%
// lines such as Over 0.5 goals) takes every slot from matches that can actually be checked.
export function byPriority(a: { best: LadderLine | null }, b: { best: LadderLine | null }): number {
  const priced = Number(b.best?.odds != null) - Number(a.best?.odds != null);
  return priced !== 0 ? priced : (b.best?.pFinal ?? 0) - (a.best?.pFinal ?? 0);
}

// v7: a gated match outside the top-20 shortlist gets no research and no Claude call, so it is
// never a pick. Always SKIP, never an auto-BET (unlike v5's autoVerdict above) - a pick needs
// Claude's judgment, full stop.
export function outsideShortlistVerdict(): Verdict {
  return {
    verdict: 'SKIP',
    stake: 0,
    reasons: ['Outside the top 20 gated matches by market chance', 'No Claude review for this match', 'A pick needs a Claude BET'],
    caseAgainst: 'Not reviewed: only the top 20 gated matches get a Claude verdict.',
    confidence: 0,
    skipReason: 'Outside shortlist (top 20 by market chance), no Claude review.',
    lineIndex: 0,
    source: 'code',
  };
}

// A BET must be a shown tier with a bookmaker price to check value against. Applied to Claude's
// verdict after the fact: the model may call it, the rules decide whether it stands.
export function gateVerdict(v: Verdict, picked: LadderLine | undefined): Verdict {
  if (v.verdict !== 'BET') return v;
  if (!picked) return { ...v, verdict: 'SKIP', stake: 0, skipReason: 'No line to back.' };
  if (picked.tier === 'TRACKED') return { ...v, verdict: 'SKIP', stake: 0, skipReason: 'Backed line is below 60% (tracked tier). Not a pick.' };
  if (picked.odds === null) return { ...v, verdict: 'SKIP', stake: 0, skipReason: 'No bookmaker price to check value against. Not a pick until a price exists.' };
  return v;
}
