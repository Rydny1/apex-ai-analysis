// Staking comparison (D5): flat vs quarter Kelly, on EDGE picks and on all T1/T2 picks, per era.
import { Era, stat, pct, f2 } from './lib';
import { build, picksOf, tierOf, save } from './engine';
import { big3Picks } from './edge';
import { simulate, Cand } from './portfolio';
const B = build(); const matches = B.matches;
const b3 = big3Picks(matches).map((l) => { const x = B.lines.find((q) => q.m.id === l.m.id && q.mkt === l.mkt)!; return x; });
const tb = b3.filter((l) => l.m.era === 'tune'); const uplift = (stat(tb).hit - tb.reduce((a, l) => a + (l.pc ?? l.p), 0) / tb.length) / 2; // half of the tuning uplift
console.log('EDGE Kelly p = corrected chance + half of the tuning uplift:', pct(uplift, 2));
const rep: Record<string, unknown> = {};
const sets: [string, (era: Era) => Cand[]][] = [
  ['EDGE picks only (Portugal big 3)', (era) => b3.filter((l) => l.m.era === era).map((l) => ({ l, edge: true, tier: 'E' as const, pOverride: (l.pc ?? l.p) + uplift }))],
  ['T1+T2 literal rule A (top leagues)', (era) => picksOf(B.lines.filter((l) => l.m.group === 'top' && l.m.era === era), { minP: 0.7, breakEven: true, useCorrected: true }).map((l) => ({ l, edge: false, tier: tierOf(l.pc!) as 'T1' | 'T2' }))],
  ['T1+T2 diagnostic B no break-even (top)', (era) => picksOf(B.lines.filter((l) => l.m.group === 'top' && l.m.era === era), { minP: 0.7, breakEven: false, useCorrected: true }).map((l) => ({ l, edge: false, tier: tierOf(l.pc!) as 'T1' | 'T2' }))],
];
for (const [name, f] of sets) {
  console.log('\n' + name);
  for (const era of ['tune', 'valid', 'seen'] as Era[]) {
    const c = f(era);
    for (const mode of ['flat', 'kelly'] as const) {
      const r = simulate(c, mode);
      console.log(` ${era.padEnd(5)} ${mode.padEnd(5)} bets ${String(r.bets).padStart(4)} windows ${String(r.windows).padStart(3)} stopped ${r.skipped} | growth ${pct(r.growth).padStart(8)} worst drop ${pct(r.maxDD).padStart(6)} longest losing run ${r.runBets} bets / ${r.runWindows} windows | hit ${pct(r.hit)} ROI on staked ${pct(r.roiOnStaked)}`);
      rep[`${name}|${era}|${mode}`] = { ...r, curve: undefined };
      rep[`curve|${name}|${era}|${mode}`] = r.curve;
    }
  }
}
save('staking.json', rep);
