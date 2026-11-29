// Tiers are plain probability bands on the FINAL (bookie-blended) probability:
//   T1 = 80% and up, T2 = 60% to 80%, below 60% = tracked, never shown as a pick.
import { config } from '../../config';

export type LineTier = 'T1' | 'T2' | 'TRACKED';

export function tierOf(pFinal: number): LineTier {
  if (pFinal >= config.engine.tierT1) return 'T1';
  if (pFinal >= config.engine.tierT2) return 'T2';
  return 'TRACKED';
}

export function isShownTier(tier: LineTier): boolean {
  return tier === 'T1' || tier === 'T2';
}
