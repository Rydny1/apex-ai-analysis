// Plain-text table of a v6 run for the command line. Numbers first.
import { rigaTime } from './email';
import type { V6Report } from './run';
import { byRank } from './run';

const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const pct = (p: number) => `${(p * 100).toFixed(1)}%`;

export function formatReport(r: V6Report): string {
  const out: string[] = ['', `APEX v6 run ${r.runId ?? '(not saved)'}  trigger=${r.trigger}  window ${r.window.from.toISOString().slice(0, 16)} to ${r.window.to.toISOString().slice(0, 16)} UTC`, ''];
  out.push(pad('KICKOFF (Riga)', 17) + pad('MATCH', 40) + pad('PICK', 34) + pad('CHANCE', 8) + pad('ODDS', 6) + pad('BE%', 7) + pad('KIND', 7) + pad('STAKE', 7) + 'NEWS / LABELS');
  out.push('-'.repeat(150));
  for (const m of [...r.matches].sort((a, b) => (a.pick ? 0 : 1) - (b.pick ? 0 : 1) || byRank(a, b))) {
    const p = m.pick;
    const flags = m.news ? `${m.news.flags.length} flag(s)` : 'no news';
    out.push(pad(rigaTime(m.fixture.kickoff), 17) + pad(`${m.fixture.home.name} v ${m.fixture.away.name}`, 40) + pad(p ? p.line.label : 'no pick', 34) + pad(p ? pct(p.line.p) : '', 8) + pad(p ? p.line.avgOdds.toFixed(2) : '', 6) + pad(p ? pct(p.line.breakEven) : '', 7) + pad(p ? p.kind : '', 7) + pad(p && p.stakePct ? `${p.stakePct}%` : '-', 7) + `${p ? flags + ', ' : ''}${m.labels.join(', ')}`);
  }
  for (const m of r.matches.filter((x) => x.pick && x.read)) {
    out.push('', `${m.fixture.home.name} v ${m.fixture.away.name} - ${m.pick!.line.label} (${m.pick!.kind}, risk ${m.read!.risk}${m.read!.source === 'code' ? ', code read' : ''})`);
    m.read!.reasons.forEach((x) => out.push(`    + ${x}`));
    out.push(`    - against: ${m.read!.case_against}`);
    for (const f of m.news?.flags ?? []) out.push(`    ! ${f.team} ${f.type} (${f.severity}): ${f.text} [${f.source}]`);
  }
  const c = r.counts;
  out.push('', `Fixtures ${c.fixtures} | with odds ${c.withOdds} | picks ${c.picks} (EDGE ${c.edge}, T1 ${c.t1}, T2 ${c.t2}) | info ${c.info} | news checked ${c.newsChecked}`);
  out.push(`Claude $${r.costUsd.toFixed(3)} (${r.calls.claude} calls) | Gemini calls ${r.calls.gemini} | Tavily credits ${r.calls.tavily} | odds credits left ${r.oddsCreditsLeft ?? 'unknown'}`);
  if (r.notes.length) out.push('', 'Notes (what was missing):', ...r.notes.map((n) => `  * ${n}`));
  out.push('');
  return out.join('\n');
}
