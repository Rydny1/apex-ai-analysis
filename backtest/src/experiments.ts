// The experiment registry (spec section 3.5: ONE change per experiment, max 60).
// Every experiment is "its parent's settings + exactly one changed setting". The runner checks the
// diff and refuses an experiment that changes anything else. Add new experiments at the END only.
import { DEFAULT_EVAL, type EvalConfig } from './evaluate';
import { DEFAULT_MODEL, type ModelConfig } from './model';

export interface Settings {
  model: ModelConfig;
  eval: EvalConfig & { learnBlend: boolean };
}

export interface Experiment {
  id: number;
  parent: number | null;
  change: string; // plain words: the ONE thing changed
  patch: (s: Settings) => Settings;
}

export const BASE: Settings = { model: DEFAULT_MODEL, eval: { ...DEFAULT_EVAL, learnBlend: false } };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
function edit(s: Settings, f: (c: Settings) => void): Settings {
  const c = clone(s);
  f(c);
  return c;
}

export const MAX_EXPERIMENTS = 60;

export const EXPERIMENTS: Experiment[] = [
  { id: 1, parent: null, change: 'BASELINE (a): bookie only. The v5 engine with blend weight 0, so every line uses the de-vigged market-average probability', patch: (s) => edit(s, (c) => { c.eval.blend.defaultWeight = 0; }) },
  { id: 2, parent: null, change: 'BASELINE (c): current APEX v5 model as built (last 10 matches this season, k = 5), fixed blend 0.6, pick rule (a), flat 2%', patch: (s) => s },
  { id: 3, parent: 2, change: 'Team ratings model (attack and defence from all history, half-life 180 days, no Dixon-Coles) instead of the v5 last-10 model', patch: (s) => edit(s, (c) => { c.model.kind = 'ratings'; }) },
  { id: 4, parent: 3, change: 'Half-life 60 days (was 180)', patch: (s) => edit(s, (c) => { c.model.ratings.halfLifeDays = 60; }) },
  { id: 5, parent: 3, change: 'Half-life 120 days (was 180)', patch: (s) => edit(s, (c) => { c.model.ratings.halfLifeDays = 120; }) },
  { id: 6, parent: 3, change: 'Half-life 270 days (was 180)', patch: (s) => edit(s, (c) => { c.model.ratings.halfLifeDays = 270; }) },
  { id: 7, parent: 3, change: 'Half-life 365 days (was 180)', patch: (s) => edit(s, (c) => { c.model.ratings.halfLifeDays = 365; }) },
  { id: 8, parent: 3, change: 'Dixon-Coles low-score correction, rho fitted from past matches only', patch: (s) => edit(s, (c) => { c.model.dc = 'auto'; }) },
  { id: 9, parent: 3, change: 'Rating prior weight 8 pseudo-matches (was 4)', patch: (s) => edit(s, (c) => { c.model.ratings.priorWeight = 8; }) },
  { id: 10, parent: 3, change: 'Rating prior weight 2 pseudo-matches (was 4)', patch: (s) => edit(s, (c) => { c.model.ratings.priorWeight = 2; }) },
  { id: 11, parent: 3, change: 'Promoted-team prior strength 0.20 (was 0.12)', patch: (s) => edit(s, (c) => { c.model.ratings.newTeamStrength = 0.2; }) },
  { id: 12, parent: 3, change: 'Corner and shot dispersion scaled by 1.15 (was 1.0)', patch: (s) => edit(s, (c) => { c.model.phiScale = 1.15; }) },
  { id: 13, parent: 3, change: 'Blend weight learned per market group (linear blend, fitted on the other tuning season) instead of fixed 0.6', patch: (s) => edit(s, (c) => { c.eval.learnBlend = true; }) },
  { id: 14, parent: 13, change: 'Learned blend done on log-odds (logistic) instead of probabilities', patch: (s) => edit(s, (c) => { c.eval.blend.mode = 'logit'; }) },
  { id: 15, parent: 3, change: 'Corners and shots from the v5 last-10 shrinkage instead of the ratings fitter', patch: (s) => edit(s, (c) => { c.model.statRatings = false; }) },
];

// ---- diffing: how many settings differ between parent and child ---------------------------

function flatten(prefix: string, v: unknown, out: Map<string, string>) {
  if (v !== null && typeof v === 'object' && !Array.isArray(v) && !prefix.endsWith('weights')) {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) flatten(prefix ? `${prefix}.${k}` : k, x, out);
  } else out.set(prefix, JSON.stringify(v));
}

export function changedSettings(a: Settings, b: Settings): string[] {
  const fa = new Map<string, string>();
  const fb = new Map<string, string>();
  flatten('', a, fa);
  flatten('', b, fb);
  const keys = new Set([...fa.keys(), ...fb.keys()]);
  return [...keys].filter((k) => fa.get(k) !== fb.get(k)).sort();
}

export function settingsFor(id: number): { settings: Settings; changed: string[]; parent: number | null } {
  const exp = EXPERIMENTS.find((e) => e.id === id);
  if (!exp) throw new Error(`No experiment ${id}`);
  const parent = exp.parent === null ? BASE : settingsFor(exp.parent).settings;
  const settings = exp.patch(clone(parent));
  const changed = changedSettings(parent, settings);
  return { settings, changed, parent: exp.parent };
}
