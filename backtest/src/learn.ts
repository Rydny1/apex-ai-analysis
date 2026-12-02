// Learns one blend weight per market group (spec section 4.3). The weight is the share of the
// APEX probability in the blend of the two log-odds (or probabilities); the rest is the bookie.
// It is fitted by minimising log loss on one tuning season and USED on the other, so the result
// reported for a season never comes from weights fitted on that same season.
import { blendP, type BlendConfig, type LineRec } from './evaluate';

const clip = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));

function loss(rows: LineRec[], w: number, mode: BlendConfig['mode']): number {
  let s = 0;
  for (const r of rows) {
    const p = clip(blendP(r.pApex, r.pBookie, w, mode));
    s -= r.outcome === 'win' ? Math.log(p) : Math.log(1 - p);
  }
  return s / rows.length;
}

/** Golden-section search for w in [0, 1]; deterministic. */
export function learnWeights(records: LineRec[], mode: BlendConfig['mode']): Record<string, number> {
  const byGroup = new Map<string, LineRec[]>();
  for (const r of records) {
    if (r.pBookie === null || (r.outcome !== 'win' && r.outcome !== 'loss')) continue;
    const list = byGroup.get(r.group) ?? [];
    list.push(r);
    byGroup.set(r.group, list);
  }
  const out: Record<string, number> = {};
  const phi = (Math.sqrt(5) - 1) / 2;
  for (const [group, rows] of byGroup) {
    if (rows.length < 200) continue; // too little data to learn from: keep the default
    let a = 0;
    let b = 1;
    let c = b - phi * (b - a);
    let d = a + phi * (b - a);
    for (let i = 0; i < 40; i++) {
      if (loss(rows, c, mode) < loss(rows, d, mode)) b = d;
      else a = c;
      c = b - phi * (b - a);
      d = a + phi * (b - a);
    }
    out[group] = Math.round(((a + b) / 2) * 1000) / 1000;
  }
  return out;
}
