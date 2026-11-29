// One-off: builds tests/fixtures/ from data that is ALREADY in Supabase (free to read),
// so tests never spend a paid API call (CLAUDE.md rule 8).
//
//   npx tsx scripts/make-fixtures.ts [runId]
//
//   football-data.json  real responses, copied from the api_cache table
//   odds.json           odds events RECONSTRUCTED from the stored odds_snapshots of one run
//                       (the raw the-odds-api JSON was never saved), one bookmaker per stored book
//   claude.json         the real Claude verdicts saved on that run's lines
//   gemini-reply.json   a HAND-WRITTEN sample of a research reply, for parser tests only
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (m && !line.trim().startsWith('#')) process.env[m[1]] = m[2].trim().replace(/^"(.*)"$/, '$1');
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!, { auth: { persistSession: false } });

const SPORT_KEY: Record<string, string> = { PL: 'soccer_epl', PD: 'soccer_spain_la_liga', SA: 'soccer_italy_serie_a', BL1: 'soccer_germany_bundesliga', FL1: 'soccer_france_ligue_one', CL: 'soccer_uefa_champs_league', DED: 'soccer_netherlands_eredivisie', PPL: 'soccer_portugal_primeira_liga', ELC: 'soccer_efl_champ', BSA: 'soccer_brazil_campeonato' };

interface Snap { fixture_id: string; market: string; line: number | null; side: string; odds: number; book: string | null }
interface OutcomeOut { name: string; price: number; point?: number }

function toProviderMarkets(rows: Snap[], home: string, away: string): { key: string; outcomes: OutcomeOut[] }[] {
  const markets = new Map<string, OutcomeOut[]>();
  const push = (key: string, o: OutcomeOut) => markets.set(key, [...(markets.get(key) ?? []), o]);
  for (const r of rows) {
    const price = Number(r.odds);
    const line = r.line === null ? undefined : Number(r.line);
    if (r.market === '1X2') push('h2h', { name: r.side === 'home' ? home : r.side === 'away' ? away : 'Draw', price });
    else if (r.market === 'OU') push('totals', { name: r.side === 'over' ? 'Over' : 'Under', price, point: line });
    else if (r.market === 'AH') push('spreads', { name: r.side === 'home' ? home : away, price, point: line });
    else if (r.market === 'BTTS') push('btts', { name: r.side === 'yes' ? 'Yes' : 'No', price });
    else if (r.market === 'TT_HOME' || r.market === 'TT_AWAY') push('team_totals', { name: r.side === 'over' ? 'Over' : 'Under', price, point: line });
  }
  return [...markets].map(([key, outcomes]) => ({ key, outcomes }));
}

async function main() {
  const out = path.resolve('tests/fixtures');
  fs.mkdirSync(out, { recursive: true });

  // ---- football-data: copy what the cache already holds --------------------------------
  const { data: cache, error } = await db.from('api_cache').select('cache_key, payload, fetched_at').like('cache_key', 'football-data-org:%');
  if (error) throw error;
  const matches: Record<string, unknown> = {};
  const tables: Record<string, unknown> = {};
  let capturedAt = '';
  for (const row of cache ?? []) {
    const key = row.cache_key as string;
    const m = key.match(/^football-data-org:matches:([A-Z0-9]+):/);
    const t = key.match(/^football-data-org:tables:([A-Z0-9]+)$/);
    if (m) {
      matches[m[1]] = row.payload;
      if (!capturedAt || (row.fetched_at as string) < capturedAt) capturedAt = row.fetched_at as string;
    }
    if (t) tables[t[1]] = row.payload;
  }
  // the window the saved fixtures were pulled for; replay runs "as of" just before it
  const capturedDay = new Date(capturedAt);
  const replayNow = new Date(Date.UTC(capturedDay.getUTCFullYear(), capturedDay.getUTCMonth(), capturedDay.getUTCDate(), 3, 15)).toISOString();
  fs.writeFileSync(path.join(out, 'football-data.json'), JSON.stringify({ capturedAt: replayNow, matches, tables }, null, 1));

  // ---- odds + Claude verdicts from one stored run ---------------------------------------
  let runId = process.argv[2];
  if (!runId) {
    const { data: best } = await db.from('runs').select('id').eq('status', 'completed').gt('cost_claude', 0).order('started_at', { ascending: false }).limit(1).maybeSingle();
    runId = best!.id as string;
  }
  const { data: runMatches } = await db.from('matches').select('id, external_fixture_id, league, home_team, away_team, kickoff').eq('run_id', runId);
  const byFixture = new Map((runMatches ?? []).map((m) => [m.external_fixture_id as string, m]));
  const { data: snaps } = await db.from('odds_snapshots').select('fixture_id, market, line, side, odds, book').eq('run_id', runId).limit(5000);
  const grouped = new Map<string, Map<string, Snap[]>>();
  for (const s of (snaps ?? []) as Snap[]) {
    const byBook = grouped.get(s.fixture_id) ?? new Map<string, Snap[]>();
    const book = s.book ?? 'book';
    byBook.set(book, [...(byBook.get(book) ?? []), s]);
    grouped.set(s.fixture_id, byBook);
  }
  const events: Record<string, unknown[]> = {};
  for (const [fixtureId, byBook] of grouped) {
    const m = byFixture.get(fixtureId);
    if (!m) continue;
    const sport = SPORT_KEY[m.league as string];
    if (!sport) continue;
    const bookmakers = [...byBook].map(([title, rows]) => ({ key: title.toLowerCase().replace(/\W+/g, '_'), title, last_update: replayNow, markets: toProviderMarkets(rows, m.home_team as string, m.away_team as string) })).filter((b) => b.markets.length > 0);
    (events[sport] ??= []).push({ id: `fixture-${fixtureId}`, sport_key: sport, commence_time: m.kickoff, home_team: m.home_team, away_team: m.away_team, bookmakers });
  }
  fs.writeFileSync(path.join(out, 'odds.json'), JSON.stringify({ note: 'Reconstructed from odds_snapshots, not a raw the-odds-api response.', events }, null, 1));

  const { data: chosen } = await db.from('lines').select('is_best, verdict, stake, reasons, matches!inner(external_fixture_id)').eq('run_id', runId).not('reasons', 'is', null);
  const claude: Record<string, unknown> = {};
  for (const l of chosen ?? []) {
    const r = l.reasons as { reasons: string[]; case_against: string; confidence: number; skip_reason: string | null; source: string };
    if (r.source !== 'claude') continue;
    const fixtureId = (l.matches as unknown as { external_fixture_id: string }).external_fixture_id;
    claude[fixtureId] = { verdict: l.verdict, stake: Number(l.stake ?? 0), reasons: r.reasons, caseAgainst: r.case_against, confidence: r.confidence, skipReason: r.skip_reason, lineIndex: l.is_best ? 0 : 1, source: 'claude' };
  }
  fs.writeFileSync(path.join(out, 'claude.json'), JSON.stringify(claude, null, 1));

  console.log(`football-data: ${Object.keys(matches).length} leagues, ${Object.keys(tables).length} tables, replay now ${replayNow}`);
  console.log(`odds: ${Object.values(events).flat().length} events in ${Object.keys(events).length} sports (from run ${runId})`);
  console.log(`claude verdicts: ${Object.keys(claude).length}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
