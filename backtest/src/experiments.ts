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
