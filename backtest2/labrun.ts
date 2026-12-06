// Lab runner. `npx tsx backtest2/labrun.ts <ideaId>` evaluates one idea from labideas.ts and appends it to LAB.md
// (tuning numbers + verdict only: the lab-researcher never sees validation) and LAB_FULL.md (everything, for the report).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stat, pct, f2, TUNE, VALID } from './lib';
import { labData, Ctx } from './labctx';
import { IDEAS } from './labideas';

const DIR = __dirname; const LAB = path.join(DIR, 'LAB.md'), FULL = path.join(DIR, 'LAB_FULL.md'), STATE = path.join(DIR, 'results', 'lab_state.json');
interface State { done: number[]; noGain: number; kept: { id: number; ids: string[] }[]; startMs: number }
const st: State = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { done: [], noGain: 0, kept: [], startMs: Date.now() };

export function evalIdea(id: number, reason?: string) {
  const idea = IDEAS.find((i) => i.id === id); if (!idea) throw new Error('no idea ' + id);
  const { ctxs } = labData(); const sel = ctxs.filter((c) => { try { return idea.sel(c); } catch { return false; } });
  const S = (era: string) => stat(sel.filter((c) => c.m.era === era).map((c) => c.l), (l) => l.pc ?? l.p);
  const t = S('tune'), v = S('valid'), s = S('seen');
  const posS = (seasons: string[]) => seasons.filter((x) => { const q = sel.filter((c) => c.season === x).map((c) => c.l); return q.length > 0 && stat(q).roi > 0; }).length;
  const tp = posS(TUNE), vp = posS(VALID);
  const N = id; const tBar = 1.5 + 0.03 * N, vBar = 1.0 + 0.03 * N;
  const keptIds = new Set(st.kept.flatMap((k) => k.ids));
  for (const c of ctxs) if (c.league === 'P1' && (c.mkt === 'H' || c.mkt === 'A') && c.odds <= 1.45 && c.isFav && c.big3) keptIds.add(c.l.m.id + c.l.mkt); // Portugal big 3 edge already in the EDGE list
  const vIds = sel.filter((c) => c.m.era === 'valid').map((c) => c.l.m.id + c.l.mkt);
  const overlap = vIds.length ? vIds.filter((x) => keptIds.has(x)).length / vIds.length : 0;
  const q = t.n >= 100 && t.roi > 0 && t.z >= tBar && v.n >= 60 && v.roi > 0 && v.z >= vBar && vp >= 2 && overlap < 0.5;
  return { idea, t, v, s, tp, vp, tBar, vBar, overlap, qualifies: q, ids: sel.filter((c) => c.m.era !== 'tune').map((c) => c.l.m.id + c.l.mkt) };
}
if (require.main === module) {
  const id = Number(process.argv[2]); const r = evalIdea(id);
  if (!st.done.includes(id)) {
    st.done.push(id);
    if (r.qualifies && st.kept.length < 3) { st.kept.push({ id, ids: r.ids }); st.noGain = 0; } else st.noGain++;
    const verdict = r.qualifies && st.kept.some((k) => k.id === id) ? 'KEPT (candidate edge, reviewer must still pass it)' : 'KILLED';
    if (!existsSync(LAB)) writeFileSync(LAB, readFileSync(path.join(DIR, 'LAB_HEAD.md'), 'utf8'));
    appendFileSync(LAB, `\n## Idea ${id}: ${r.idea.name}\n- Reason: ${r.idea.why}\n- Tuning result: n ${r.t.n}, hit ${pct(r.t.hit)}, avg odds ${f2(r.t.avgOdds)}, ROI ${pct(r.t.roi)}, z ${f2(r.t.z, 1)} (bar ${f2(r.tBar, 1)}), tuning seasons positive ${r.tp}/4\n- Verdict: ${verdict}. (Validation numbers are withheld from this file; see the final report.)\n`);
    if (!existsSync(FULL)) writeFileSync(FULL, '# Lab full log (includes validation numbers; the lab-researcher must NOT read this file)\n');
    appendFileSync(FULL, `\n## Idea ${id}: ${r.idea.name}\n- Reason: ${r.idea.why}\n- Tune: n ${r.t.n} hit ${pct(r.t.hit)} odds ${f2(r.t.avgOdds)} ROI ${pct(r.t.roi)} z ${f2(r.t.z, 1)} seasons+ ${r.tp}/4 (bar z ${f2(r.tBar, 1)})\n- Valid: n ${r.v.n} hit ${pct(r.v.hit)} odds ${f2(r.v.avgOdds)} ROI ${pct(r.v.roi)} z ${f2(r.v.z, 1)} seasons+ ${r.vp}/3 (bar z ${f2(r.vBar, 1)}) overlap ${pct(r.overlap, 0)}\n- Seen before (info): n ${r.s.n} hit ${pct(r.s.hit)} ROI ${pct(r.s.roi)}\n- Qualifies: ${r.qualifies}; no-gain streak now ${st.noGain}; kept so far ${st.kept.length}\n`);
    writeFileSync(STATE, JSON.stringify(st));
  }
  console.log(`IDEA ${id} ${r.idea.name}\n tune n ${r.t.n} hit ${pct(r.t.hit)} ROI ${pct(r.t.roi)} z ${f2(r.t.z, 1)} (bar ${f2(r.tBar, 1)})  seasons+ ${r.tp}/4\n verdict ${r.qualifies ? 'QUALIFIES' : 'killed'}  | no-gain streak ${st.noGain} | kept ${st.kept.length} | hours used ${((Date.now() - st.startMs) / 3.6e6).toFixed(2)}`);
}
