// The "too good" guard (spec section 3.6, wording fixed 2026-12-03): ROI above +10% over 300+ placed bets, or beating
// Pinnacle closing log loss by more than 0.002. Growth of a 100 bankroll is not a trigger.
import { seasonLabel } from './data';
import type { SeasonResult } from './evaluate';

export function flagsFor(seasons: SeasonResult[]): string[] {
  const flags: string[] = [];
  for (const s of seasons) {
    const a = s.accuracy;
    if (a.pinnacle !== null && a.blendOnPinnacleItems !== null && a.blendOnPinnacleItems < a.pinnacle - 0.002) flags.push(`TOO GOOD ${seasonLabel(s.season)}: blend log loss ${a.blendOnPinnacleItems.toFixed(4)} beats Pinnacle closing ${a.pinnacle.toFixed(4)} by more than 0.002`);
    if (s.picks.placed >= 300 && (s.picks.roiPct ?? 0) > 10) flags.push(`TOO GOOD ${seasonLabel(s.season)}: ${s.picks.n} bets, ROI ${(s.picks.roiPct ?? 0).toFixed(1)}%`);
  }
  return flags;
}
