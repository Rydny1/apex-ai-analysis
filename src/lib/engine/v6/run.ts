// One APEX v6 run (docs/APEX_V6_SPEC.md). Runs as a Node script (scripts/run-apex.ts).
//   S1 scan      football-data.org fixtures
//   S2 odds      the-odds-api, one call per league (1X2, totals, handicaps)
//   S3 base      per match: power de-vigged fair chance and average price per line (code)
//   S6 pick      T1 80%+, T2 70-80%, one pick per match (rule A), EDGE = Portugal big 3 (code)
//   S5 news      Tavily + Gemini flags for matches with a pick. Never changes a number
//   S7 read      Claude: 3 reasons + the case against, top picks only
//   S9 save      Supabase, then email
// "Nothing blocks": any missing piece lowers confidence and adds a label. Only a total data
// outage (no league fixtures at all) ends a run.
import { config, type LeagueConfig } from '../../config';
import { createAdminClient } from '../../supabase/admin';
import { fetchMatches } from '../../data/football-data-org';
import { fetchLeagueEvents, normaliseEventQuotes, type NormQuote } from '../../data/odds';
import { matchFixtureToEvent } from '../../data/team-match';
import type { FixtureInfo } from '../apex-types';
import { replayOn } from '../replay';
import { smokeTestResearch } from '../research';
import { computeWindow } from '../window';
import { buildV6Lines } from './consensus';
import { checkNews, type NewsCheck } from './news';
import { decorate, infoLine, pickForMatch, tierOf, type MatchPick, type PricedLine } from './picks';
import { claudeUsd, codeRead, getRead, readDataBlock, type LlmUsage, type Read } from './read';

export interface RunOptions {
  trigger: 'cron' | 'manual';
  days?: number;
  today?: boolean; // only matches that kick off before the end of today (Riga time)
  limit?: number;
  leagues?: string[];
  save: boolean;
  news: boolean;
  ai: boolean;
  now?: Date;
  log?: (m: string) => void;
}

export interface V6Match {
  fixture: FixtureInfo;
  oddsEventId: string | null;
  nBooks: number;
  labels: string[];
  confidence: number;
  lines: PricedLine[];
  pick: MatchPick | null;
  info: boolean; // the pick is shown as information only (below the bar)
  news: NewsCheck | null;
  read: Read | null;
}

export interface V6Report {
  runId: string | null;
  trigger: 'cron' | 'manual';
  window: { from: Date; to: Date };
  matches: V6Match[];
  notes: string[];
  costUsd: number;
  calls: { gemini: number; claude: number; tavily: number };
  oddsCreditsLeft: number | null;
  counts: { fixtures: number; withOdds: number; picks: number; edge: number; t1: number; t2: number; info: number; newsChecked: number };
}

const DAY = 86_400_000;
const rigaDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Riga' }).format(d);

// The last instant of today in Riga time.
export function endOfRigaDay(now: Date): Date {
  const day = rigaDate(now);
  let t = now.getTime();
  while (rigaDate(new Date(t + 15 * 60_000)) === day) t += 15 * 60_000;
  return new Date(t + 14 * 60_000);
}

export const isPickKind = (m: V6Match) => m.pick && !m.info;

export async function runApex(options: RunOptions): Promise<V6Report> {
  const log = options.log ?? (() => undefined);
  const now = options.now ?? new Date();
  const window = options.today ? { from: now, to: endOfRigaDay(now) } : computeWindow(now, options.trigger, options.days);
  const notes: string[] = [];
  const calls = { gemini: 0, claude: 0, tavily: 0 };
  const usage: LlmUsage = { inputTokens: 0, outputTokens: 0 };
  let oddsCreditsLeft: number | null = null;
  let oddsBase = 0;

  const db = options.save ? createAdminClient() : null;
  let runId: string | null = null;
  const progress = async (pct: number, stage: string) => {
    log(`[${String(pct).padStart(3)}%] ${stage}`);
    if (db && runId) await db.from('runs').update({ progress_pct: pct, progress_stage: stage }).eq('id', runId).then(() => undefined, () => undefined);
  };
  if (db) {
    const { data, error } = await db
      .from('runs')
      .insert({ trigger: options.trigger, engine: 'v6', is_test: !(process.env.GITHUB_ACTIONS || process.env.APEX_REAL_RUN), status: 'running', window_start: window.from.toISOString().slice(0, 10), window_end: window.to.toISOString().slice(0, 10), progress_pct: 0, progress_stage: 'Starting' })
      .select('id')
      .single();
    if (error || !data) throw new Error(`could not create the run row: ${error?.message ?? 'unknown'}`);
    runId = data.id as string;
  }

  try {
    // ---- S1 scan ----
    await progress(3, 'S1 scanning fixtures');
    const leagues: LeagueConfig[] = config.leagues.filter((l) => !options.leagues || options.leagues.includes(l.code));
    const dateFrom = window.from.toISOString().slice(0, 10);
    const dateTo = window.to.toISOString().slice(0, 10);
    const fixtures: FixtureInfo[] = [];
    let leaguesOk = 0;
    for (const league of leagues) {
      try {
        const ms = await fetchMatches(league.code, dateFrom, dateTo);
        leaguesOk += 1;
        for (const m of ms) {
          const ko = new Date(m.utcDate);
          if (m.status !== 'SCHEDULED' && m.status !== 'TIMED') continue;
          if (ko < now || ko > window.to) continue;
          fixtures.push({ fixtureId: String(m.id), leagueCode: league.code, leagueName: league.name, home: { id: m.homeTeam.id, name: m.homeTeam.name }, away: { id: m.awayTeam.id, name: m.awayTeam.name }, kickoff: m.utcDate });
        }
        log(`  ${league.code}: ${ms.length} matches in window`);
      } catch (e) {
        notes.push(`fixtures for ${league.name} unavailable: ${e instanceof Error ? e.message : e}`);
      }
    }
    if (leaguesOk === 0) throw new Error('total data outage: football-data.org returned nothing for any league');
    fixtures.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
    const selected = options.limit ? fixtures.slice(0, options.limit) : fixtures;
    log(`S1 done: ${fixtures.length} fixtures, ${selected.length} selected`);
    if (selected.length === 0) notes.push('no fixtures in the window');

    // ---- S2 odds ----
    await progress(15, 'S2 fetching odds');
    const quotes = new Map<string, NormQuote[]>();
    const eventId = new Map<string, string>();
    const unmatched: string[] = [];
    for (const league of leagues) {
      const lf = selected.filter((f) => f.leagueCode === league.code);
      if (lf.length === 0) continue;
      if (oddsCreditsLeft !== null && oddsCreditsLeft < config.oddsApi.creditsPerBaseCall) {
        notes.push(`odds credits spent (${oddsCreditsLeft} left): ${league.name} runs without odds`);
        continue;
      }
      try {
        const { events, quota } = await fetchLeagueEvents(league.oddsKey);
        oddsCreditsLeft = quota.remaining;
        oddsBase += quota.last ?? config.oddsApi.creditsPerBaseCall;
        const cand = events.map((e) => ({ id: e.id, home: e.home_team, away: e.away_team, commence: e.commence_time, raw: e }));
        for (const f of lf) {
          const hit = matchFixtureToEvent({ home: f.home.name, away: f.away.name, kickoff: f.kickoff }, cand);
          if (!hit) {
            unmatched.push(`${f.home.name} vs ${f.away.name} (${league.code})`);
            continue;
          }
          eventId.set(f.fixtureId, hit.event.raw.id);
          quotes.set(f.fixtureId, normaliseEventQuotes(hit.event.raw));
        }
        log(`  ${league.code}: ${events.length} odds events, credits left ${oddsCreditsLeft}`);
      } catch (e) {
        notes.push(`odds for ${league.name} unavailable: ${e instanceof Error ? e.message : e}`);
      }
    }
    if (unmatched.length) {
      notes.push(`${unmatched.length} fixtures had no matching odds event`);
      for (const u of unmatched) log(`  unmatched fixture: ${u}`);
    }

    // ---- S3 + S6: lines, tiers, one pick per match ----
    await progress(30, 'S3 pricing and S6 picks');
    const matches: V6Match[] = selected.map((f) => {
      const q = quotes.get(f.fixtureId);
      const lines = q ? decorate(buildV6Lines(q), f.home.name, f.away.name) : [];
      const nBooks = lines.length ? Math.max(...lines.map((l) => l.nBooks)) : 0;
      const labels: string[] = [];
      if (!q) labels.push('no odds');
      else if (nBooks < 5) labels.push('few bookmakers');
      const pick = pickForMatch(f.leagueCode, f.home.name, f.away.name, lines);
      return { fixture: f, oddsEventId: eventId.get(f.fixtureId) ?? null, nBooks, labels, confidence: q ? (nBooks >= 5 ? 100 : 70) : 0, lines, pick, info: false, news: null, read: null };
    });
    // too few picks: still show the most likely lines as information, never staked
    const real = matches.filter((m) => m.pick).length;
    if (real < config.v6.infoPicksMin) {
      const cands = matches
        .filter((m) => !m.pick)
        .map((m) => ({ m, l: infoLine(m.lines) }))
        .filter((x): x is { m: V6Match; l: PricedLine } => x.l !== null)
        .sort((a, b) => b.l.p - a.l.p)
        .slice(0, config.v6.infoPicksMin - real);
      for (const { m, l } of cands) {
        m.pick = { line: l, kind: 'INFO', stakePct: 0 };
        m.info = true;
        m.labels.push('information only');
      }
      if (cands.length) notes.push(`only ${real} pick(s) cleared the bar, so the top ${cands.length} line(s) are shown as information (no stake)`);
    }
    const pickMatches = () => matches.filter((m) => m.pick && !m.info).sort(byRank);
    log(`S6 done: ${pickMatches().length} picks (${pickMatches().filter((m) => m.pick!.kind === 'EDGE').length} EDGE)`);

    // ---- S5 news check, only matches with a pick ----
    await progress(45, 'S5 news check');
    const targets = pickMatches().slice(0, config.v6.newsTopMatches);
    let tavilyCredits = 0;
    if (replayOn()) notes.push('fixtures replay: no saved news response, so no news check');
    else if (!options.news) notes.push('news check skipped (--no-news)');
    else if (targets.length) {
      const smoke = await smokeTestResearch();
      calls.gemini += 1;
      if (!smoke.ok) {
        notes.push(`news check off: ${smoke.detail}`);
      } else {
        const deadline = Date.now() + 20 * 60_000;
        let failed = 0;
        for (const m of targets) {
          if (calls.gemini >= config.v6.caps.geminiCalls || tavilyCredits + 2 > config.v6.caps.tavilyCredits || Date.now() > deadline) {
            notes.push('news check stopped at its cap or time budget - the rest have no news check');
            break;
          }
          calls.gemini += 1;
          try {
            m.news = await checkNews(m.fixture, new Date(), smoke.model ?? undefined, deadline);
            tavilyCredits += m.news.tavilyCredits;
            log(`  news ${m.fixture.home.name} v ${m.fixture.away.name}: ${m.news.flags.length} flag(s)`);
          } catch (e) {
            failed += 1;
            tavilyCredits += (e as { credits?: number }).credits ?? 0;
            log(`  news failed for ${m.fixture.home.name} v ${m.fixture.away.name}: ${e instanceof Error ? e.message : e}`);
          }
        }
        if (failed) notes.push(`${failed} pick(s) have no news check (Tavily or Gemini failed)`);
      }
      calls.tavily = tavilyCredits;
    }
    for (const m of pickMatches()) if (!m.news) m.labels.push('no news check');

    // ---- S7 Claude read, top picks ----
    await progress(70, 'S7 reading the top picks');
    const readTargets = pickMatches().slice(0, config.v6.readTopMatches);
    for (const m of pickMatches()) {
      const code = codeRead({ pick: m.pick!, news: m.news });
      const useClaude = options.ai && !replayOn() && readTargets.includes(m) && calls.claude < config.v6.caps.claudeCalls && claudeUsd(usage) < config.v6.caps.hardStopUsd;
      if (!useClaude) {
        m.read = code;
        continue;
      }
      calls.claude += 1;
      try {
        m.read = await getRead(readDataBlock({ home: m.fixture.home.name, away: m.fixture.away.name, league: m.fixture.leagueName, kickoff: m.fixture.kickoff, pick: m.pick!, news: m.news }), usage);
      } catch (e) {
        log(`  read failed for ${m.fixture.home.name} v ${m.fixture.away.name}: ${e instanceof Error ? e.message : e}`);
        m.read = code;
        m.labels.push('code read');
      }
    }

    const costUsd = claudeUsd(usage);
    const pm = pickMatches();
    const counts = {
      fixtures: fixtures.length,
      withOdds: matches.filter((m) => m.lines.length).length,
      picks: pm.length,
      edge: pm.filter((m) => m.pick!.kind === 'EDGE').length,
      t1: pm.filter((m) => m.pick!.kind === 'T1').length,
      t2: pm.filter((m) => m.pick!.kind === 'T2').length,
      info: matches.filter((m) => m.info).length,
      newsChecked: matches.filter((m) => m.news).length,
    };
    const report: V6Report = { runId, trigger: options.trigger, window, matches, notes, costUsd, calls, oddsCreditsLeft, counts };

    // ---- S9 persist ----
    if (db && runId) {
      await progress(90, 'S9 saving');
      await persist(db, runId, report);
      await db
        .from('runs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          scanned_count: fixtures.length,
          entered_count: matches.length,
          dropped_count: Math.max(0, fixtures.length - matches.length),
          cost_gemini: 0,
          cost_claude: costUsd,
          cost_usd: costUsd,
          odds_credits_left: oddsCreditsLeft,
          progress_pct: 100,
          progress_stage: 'Done',
          summary: { engine: 'v6', counts, notes, calls, usage: { claude: { ...usage, usd: costUsd, model: config.anthropic.model }, tavilyCredits, oddsCredits: { base: oddsBase, left: oddsCreditsLeft } }, window: { from: window.from.toISOString(), to: window.to.toISOString() } },
        })
        .eq('id', runId);
    }
    await progress(100, 'Done');
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (db && runId) await db.from('runs').update({ status: 'failed', completed_at: new Date().toISOString(), error: message, progress_stage: 'Failed' }).eq('id', runId).then(() => undefined, () => undefined);
    throw error;
  }
}

// EDGE first, then the most likely line first.
export function byRank(a: V6Match, b: V6Match): number {
  const e = Number(b.pick?.kind === 'EDGE') - Number(a.pick?.kind === 'EDGE');
  return e !== 0 ? e : (b.pick?.line.p ?? 0) - (a.pick?.line.p ?? 0);
}

type AdminDb = NonNullable<ReturnType<typeof createAdminClient>>;
async function insertChunked(db: AdminDb, table: string, rows: Record<string, unknown>[], size = 400) {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await db.from(table).insert(rows.slice(i, i + size));
    if (error) throw new Error(`saving ${table} failed: ${error.message}`);
  }
}

async function persist(db: AdminDb, runId: string, report: V6Report) {
  const matchRows = report.matches.map((m) => ({
    run_id: runId,
    external_fixture_id: m.fixture.fixtureId,
    competition: m.fixture.leagueName,
    league: m.fixture.leagueCode,
    home_team: m.fixture.home.name,
    away_team: m.fixture.away.name,
    kickoff: m.fixture.kickoff,
    stage: 'entered',
    odds_event_id: m.oddsEventId,
    // v6: the news-check flags live here, next to the match, and the settled result lives on the line. The January Lab joins them.
    research: { engine: 'v6', bookmakers: m.nBooks, news: m.news },
    soft_factors: null,
    model: null,
    volatility_labels: m.labels,
    data_confidence: m.confidence,
  }));
  const { data: inserted, error } = await db.from('matches').insert(matchRows).select('id, external_fixture_id');
  if (error || !inserted) throw new Error(`saving matches failed: ${error?.message ?? 'no rows'}`);
  const idByFixture = new Map(inserted.map((r) => [r.external_fixture_id as string, r.id as string]));

  const rows: Record<string, unknown>[] = [];
  for (const m of report.matches) {
    const matchId = idByFixture.get(m.fixture.fixtureId);
    if (!matchId) continue;
    const rank = new Map<PricedLine, number>();
    [...m.lines].sort((a, b) => b.p - a.p).forEach((l, i) => rank.set(l, i + 1));
    for (const l of m.lines) {
      const isPick = m.pick?.line === l;
      const kind = m.pick?.kind;
      const r = m.read;
      rows.push({
        run_id: runId,
        match_id: matchId,
        market: l.market,
        line: l.line,
        side: l.side,
        label: l.label,
        p_apex: Number(l.p.toFixed(5)),
        p_bookie: Number(l.p.toFixed(5)),
        p_final: Number(l.p.toFixed(5)),
        odds: Number(l.avgOdds.toFixed(3)),
        book: `average of ${l.nBooks} books`,
        breakeven: Number(l.breakEven.toFixed(5)),
        is_best: isPick,
        is_pick: isPick,
        is_edge: isPick && kind === 'EDGE',
        rank_in_match: rank.get(l) ?? null,
        tier: tierOf(l.p),
        verdict: isPick && kind === 'EDGE' ? 'BET' : null,
        stake: isPick && kind === 'EDGE' ? m.pick!.stakePct : null,
        reasons: isPick ? { reasons: r?.reasons ?? [], case_against: r?.case_against ?? '', risk: r?.risk, source: r?.source ?? 'none', kind, confidence: m.confidence, skip_reason: null, best_odds: l.bestOdds, best_book: l.bestBook, stake_pct: m.pick!.stakePct } : null,
        labels: isPick ? [kind === 'EDGE' ? 'EDGE' : kind === 'INFO' ? 'information only' : 'no edge, no stake'] : [],
      });
    }
  }
  await insertChunked(db, 'lines', rows);
}
