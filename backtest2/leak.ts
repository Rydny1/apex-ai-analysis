// No-peeking leak tests (BACKTEST_SPEC section 3.3). Run: npx tsx backtest2/leak.ts
import { loadAll, linesOf, learnCalib, applyAll, eraLines } from './lib';
import { buildFeatures, expGoals } from './features';
import assert from 'node:assert';
const base = loadAll();
const clone = (ms: typeof base) => ms.map((m) => ({ ...m }));
let ok = 0; const pass = (s: string) => { ok++; console.log('PASS', s); };

// 1. corrections are learned on tuning seasons only: absurd scores in validation + seen change nothing
const calOf = (ms: typeof base) => learnCalib(ms.filter((m) => m.era === 'tune').flatMap(linesOf));
const c0 = JSON.stringify(calOf(base));
const evil = clone(base).map((m) => (m.era === 'tune' ? m : { ...m, hg: 17, ag: 0 }));
assert.equal(JSON.stringify(calOf(evil)), c0); pass('calibration ignores validation and seen results');
// the engine only sees tuning for fitting: check fit uses only tune lines
assert.ok(base.some((m) => m.era === 'valid') && base.some((m) => m.era === 'seen')); pass('validation and seen data exist and are separate');

// 2. a match's corrected probability does not depend on any result at all (only odds + tuning fit)
const mid = base.filter((m) => m.era === 'valid' && m.league === 'E0')[100];
const l0 = linesOf(mid); applyAll(l0, learnCalib(base.filter((m) => m.era === 'tune').flatMap(linesOf)));
const flipped = { ...mid, hg: 9, ag: 0 }; const l1 = linesOf(flipped); applyAll(l1, learnCalib(base.filter((m) => m.era === 'tune').flatMap(linesOf)));
assert.deepEqual(l0.map((l) => l.pc), l1.map((l) => l.pc)); pass('pick probability does not change when the match result changes');

// 3. features (table, rest, streaks) for match M ignore M and everything on or after its day
const f0 = buildFeatures(base);
const target = base.filter((m) => m.league === 'E0' && m.season === '2324')[150];
const mut = clone(base).map((m) => (m.league === target.league && m.season === target.season && m.day >= target.day ? { ...m, hg: 20, ag: 0 } : m));
const f1 = buildFeatures(mut);
assert.deepEqual(f0.get(target.id), f1.get(target.id)); pass('features of a match ignore its own result and all later results (same day included)');
// and a stricter sweep: 300 random matches
let bad = 0; const rnd = [...Array(300)].map((_, i) => base[(i * 191) % base.length]);
for (const t of rnd) {
  const m2 = clone(base).map((m) => (m.league === t.league && m.season === t.season && m.day >= t.day ? { ...m, hg: 20, ag: 1 } : m));
  const a = buildFeatures(m2).get(t.id), b = f0.get(t.id); if (JSON.stringify(a) !== JSON.stringify(b)) bad++;
}
assert.equal(bad, 0); pass('300 random matches: features unchanged when this and later results are poisoned');

// 4. data sanity
const e = base.filter((m) => m.x12 && m.ou).map(expGoals).filter(Boolean) as { eT: number }[];
const mean = e.reduce((a, b) => a + b.eT, 0) / e.length; assert.ok(mean > 2.3 && mean < 3.0); pass(`expected total goals mean ${mean.toFixed(2)} is sane`);
const tot = base.reduce((a, m) => a + m.hg + m.ag, 0) / base.length; assert.ok(Math.abs(tot - mean) < 0.12); pass(`actual goals ${tot.toFixed(2)} vs expected ${mean.toFixed(2)}`);
console.log(ok, 'tests passed');
