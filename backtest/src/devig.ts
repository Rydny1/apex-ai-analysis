// Ways to remove the bookmaker's margin from a set of odds. The engine's own function (proportional) is
// what the live system uses. Power and Shin correct the favourite-longshot bias: proportional scaling
// makes favourites look a little less likely than they really are.
import { devigImpliedProbabilities } from '../../src/lib/engine/pipeline/devig';

export type DevigMethod = 'proportional' | 'power' | 'shin';

/** Probabilities (0..1) that sum to 1, in the order of the odds given. */
export function devigWith(odds: number[], method: DevigMethod): number[] {
  if (method === 'proportional') return devigImpliedProbabilities(odds).map((p) => p / 100);
  const r = odds.map((o) => 1 / o);
  const sum = r.reduce((a, b) => a + b, 0);
  if (sum <= 1 + 1e-12) return r.map((x) => x / sum); // no margin to remove
  if (method === 'power') {
    // find k > 1 with sum(r_i ^ k) = 1; the function falls as k grows, so bisection works
    let lo = 1;
    let hi = 30;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      const s = r.reduce((a, x) => a + Math.pow(x, mid), 0);
      if (s > 1) lo = mid;
      else hi = mid;
    }
    const k = (lo + hi) / 2;
    const p = r.map((x) => Math.pow(x, k));
    const t = p.reduce((a, b) => a + b, 0);
    return p.map((x) => x / t);
  }
  // Shin: p_i = (sqrt(z^2 + 4 (1 - z) r_i^2 / S) - z) / (2 (1 - z)), solve for z in (0, 1) so that sum p_i = 1
  const probs = (z: number) => r.map((x) => (Math.sqrt(z * z + (4 * (1 - z) * x * x) / sum) - z) / (2 * (1 - z)));
  let lo = 0;
  let hi = 0.999;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const s = probs(mid).reduce((a, b) => a + b, 0);
    if (s > 1) lo = mid;
    else hi = mid;
  }
  const p = probs((lo + hi) / 2);
  const t = p.reduce((a, b) => a + b, 0);
  return p.map((x) => x / t);
}
