// Orchestrates one APEX v7 "CONFLUENCE" run, S1 to S7. Runs as a Node script
// (scripts/run-apex.ts), not inside a web request, so calls can be spaced politely.
//
//   S1 scan      football-data.org fixtures for the 9 leagues
//   S2 odds      the-odds-api, one call per league, fuzzy-matched to fixtures
//   gate         market chance 65%+, odds 1.25-1.60, draws excluded - before research/Claude
//   shortlist    gated matches ranked by market chance; top 20 get research + a Claude verdict
//   S3 research  Gemini + Tavily, one grounded call per shortlisted match
//   S5A          soft factors (Gemini, inside S3; Claude only as a fallback)
//   S4 + S6      stat models and the market ladder (code)
//   S5B          Claude verdict for the shortlist - BET is required for a pick
//   votes        model >= market, no trap tag, EDGE rule -> stake in units (1 / 1.5 / 2)
//   S7           persist everything
//
// "Nothing blocks": any missing piece lowers confidence and adds a label, the run
// carries on. Only a total data outage (no league fixtures at all) ends a run.
import { config, type LeagueConfig } from '../config';
import { createAdminClient } from '../supabase/admin';
import { getCached, setCached, CACHE_TTL_SECONDS } from '../data/cache';
import { fetchLeagueTables, fetchMatches, type LeagueTables, type StandingRow } from '../data/football-data-org';
import { buildConsensus, fetchEventMarkets, fetchLeagueEvents, lineKey, normaliseEventQuotes, type Consensus, type NormQuote, type OddsEvent } from '../data/odds';
import { matchFixtureToEvent } from '../data/team-match';
import type { FixtureInfo, LadderLine, ResearchResult, SoftFactors, StatRow, Verdict } from './apex-types';
import { softFactorsDataBlock, verdictDataBlock } from './evidence';
import { blendLines, detectLineMove, generateLadder, pickBest } from './ladder';
import { byMarketChance, gateBest, gatedLines } from './gate';
import { trapTags } from './traps';
import { computeVotes, edgeVote, stakeForVotes } from './votes';
import { emptyLlmCost, estimateClaudeUsd, getSoftFactors, getVerdict, type LlmCost } from './llm';
import { estimateGeminiUsd, researchMatch, smokeTestResearch, type GeminiCost } from './research';
import { buildMatchModel, poolBaselines, shiftsFromSoftFactors, type LeagueBaselines, type MatchModel } from './stat-model';
import { STAT_KEYS } from './apex-types';
import { computeWindow } from './window';
import { outsideShortlistVerdict, gateVerdict } from './verdicts';
import { replayData, replayOn } from './replay';
import { pageAll } from '../supabase/page-all';

export interface RunOptions {
  trigger: 'cron' | 'manual';
  days?: number; // override the window length
  limit?: number; // cap fixtures (testing)
  leagues?: string[]; // restrict to these competition codes
  save: boolean;
  research: boolean;
  ai: boolean;
  extraMarkets: boolean;
  now?: Date; // fixed clock for fixture replay
  log?: (message: string) => void;
}

export interface MatchReport {
  fixture: FixtureInfo;
  oddsEventId: string | null;
  hasOdds: boolean;
  labels: string[];
  dataConfidence: number;
  research: ResearchResult | null;
  softFactors: SoftFactors | null;
  model: MatchModel | null;
  lines: LadderLine[];
  best: LadderLine | null;
  top: LadderLine[];
  verdict: Verdict | null;
  consensus: Map<string, Consensus>;
  // v7: the market gate and the vote
  gatedLines: LadderLine[];
  gateBestLine: LadderLine | null;
  topGated: LadderLine[]; // top 3 gated lines by final chance, shown to Claude
  pickedLine: LadderLine | null; // the line logged for this match: BET or SKIP, gated matches only
  votes: number | null;
  trapTagsFound: string[];
  isEdge: boolean;
}

export interface RunReport {
  runId: string | null;
  trigger: 'cron' | 'manual';
  window: { from: Date; to: Date };
  matches: MatchReport[];
  notes: string[];
  costs: { gemini: number; claude: number };
  calls: { gemini: number; claude: number };
  oddsCreditsLeft: number | null;
  counts: { fixtures: number; modelled: number; withOdds: number; withResearch: number; gated: number; bets: number; skips: number };
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Run N async jobs with at most `limit` in flight.
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// Tuesdays and Fridays left in this UTC month after today: the scheduled runs that
// will still spend base credits, which the extra-market forecast has to leave room for.
function scheduledRunsLeftThisMonth(now: Date): number {
  let count = 0;
  const month = now.getUTCMonth();
  for (let d = new Date(now.getTime() + DAY_MS); d.getUTCMonth() === month; d = new Date(d.getTime() + DAY_MS)) {
    if (d.getUTCDay() === 2 || d.getUTCDay() === 5) count += 1;
  }
  return count;
}

// The 1X2 favourite's name (lower average odds side), or null with no priced 1X2 market.
function favouriteOf(lines: LadderLine[], home: string, away: string): string | null {
  const h = lines.find((l) => l.market === '1X2' && l.side === 'home');
  const a = lines.find((l) => l.market === '1X2' && l.side === 'away');
  if (h?.odds == null || a?.odds == null) return null;
  return h.odds <= a.odds ? home : away;
}

// Fallback verdict when Claude cannot be called for a shortlisted match (budget, cap, or
// error). v7 requires a Claude BET for a pick, so this is always SKIP - never an auto-BET.
function aiUnavailableVerdict(): Verdict {
  return {
    verdict: 'SKIP',
    stake: 0,
    reasons: ['Claude verdict unavailable for this run (budget, cap, or a failed call)', 'A pick needs a Claude BET, so this is a SKIP by rule', 'The gated line is still logged with its market and model chance'],
    caseAgainst: 'No AI review of the risks was possible for this match.',
    confidence: 0,
    skipReason: 'Claude verdict unavailable; no pick without a Claude BET.',
    lineIndex: 0,
    source: 'code',
  };
}

export async function runApex(options: RunOptions): Promise<RunReport> {
  const log = options.log ?? (() => undefined);
  const now = options.now ?? new Date();
  const window = computeWindow(now, options.trigger, options.days);
  const notes: string[] = [];
  const costs = { gemini: 0, claude: 0 };
  const calls = { gemini: 0, claude: 0 };
  const claudeCost: LlmCost = emptyLlmCost();
  let oddsCreditsLeft: number | null = null;
  let oddsUsed: number | null = null;
  let baseSpent = 0;

  const db = options.save ? createAdminClient() : null;
  let runId: string | null = null;
  const progress = async (pct: number, stage: string) => {
    log(`[${String(pct).padStart(3)}%] ${stage}`);
    if (db && runId) await db.from('runs').update({ progress_pct: pct, progress_stage: stage }).eq('id', runId).then(() => undefined, () => undefined);
  };

  if (db) {
    const { data, error } = await db
      .from('runs')
      .insert({ trigger: options.trigger, engine: 'v7', is_test: !process.env.GITHUB_ACTIONS, status: 'running', window_start: window.from.toISOString().slice(0, 10), window_end: window.to.toISOString().slice(0, 10), progress_pct: 0, progress_stage: 'Starting' })
      .select('id')
      .single();
    if (error || !data) throw new Error(`could not create the run row: ${error?.message ?? 'unknown'}`);
    runId = data.id as string;
  }

  const aiSpend = () => costs.gemini + costs.claude;
  const overBudget = () => aiSpend() >= config.v7.caps.hardStopUsd;

  try {
    // ---- S1 scan ----------------------------------------------------------------------
    await progress(2, 'S1 scanning fixtures');
    const leagues: LeagueConfig[] = config.leagues.filter((l) => !options.leagues || options.leagues.includes(l.code));
    const dateFrom = window.from.toISOString().slice(0, 10);
    const dateTo = window.to.toISOString().slice(0, 10);

    const fixtures: FixtureInfo[] = [];
    let leaguesOk = 0;
    for (const league of leagues) {
      try {
        const matches = await fetchMatches(league.code, dateFrom, dateTo);
        leaguesOk += 1;
        for (const m of matches) {
          const ko = new Date(m.utcDate);
          if (m.status !== 'SCHEDULED' && m.status !== 'TIMED') continue;
          if (ko < now || ko > window.to) continue;
          fixtures.push({ fixtureId: String(m.id), leagueCode: league.code, leagueName: league.name, home: { id: m.homeTeam.id, name: m.homeTeam.name }, away: { id: m.awayTeam.id, name: m.awayTeam.name }, kickoff: m.utcDate });
        }
        log(`  ${league.code}: ${matches.length} matches in window`);
      } catch (error) {
        notes.push(`fixtures for ${league.name} unavailable: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (leaguesOk === 0) throw new Error('total data outage: football-data.org returned nothing for any league');

    fixtures.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
    const scanned = fixtures.length;
    const selected = options.limit ? fixtures.slice(0, options.limit) : fixtures;
    log(`S1 done: ${scanned} fixtures, ${selected.length} selected`);
    if (selected.length === 0) notes.push('no fixtures in the window');

    // tables only for leagues that actually have a fixture
    const tablesByLeague = new Map<string, LeagueTables>();
    for (const code of new Set(selected.map((f) => f.leagueCode))) {
      try {
        tablesByLeague.set(code, await fetchLeagueTables(code));
      } catch (error) {
        notes.push(`table for ${code} unavailable: ${error instanceof Error ? error.message : error}`);
      }
    }

    // ---- S2 odds ------------------------------------------------------------------------
    await progress(15, 'S2 fetching odds');
    const quotesByFixture = new Map<string, NormQuote[]>();
    const eventByFixture = new Map<string, { event: OddsEvent; sportKey: string }>();
    const unmatched: string[] = [];
    for (const league of leagues) {
      const leagueFixtures = selected.filter((f) => f.leagueCode === league.code);
      if (leagueFixtures.length === 0) continue;
      if (oddsCreditsLeft !== null && oddsCreditsLeft < config.oddsApi.creditsPerBaseCall) {
        notes.push(`odds credits spent (${oddsCreditsLeft} left): ${league.name} runs without odds`);
        continue;
      }
      try {
        const { events, quota } = await fetchLeagueEvents(league.oddsKey);
        oddsCreditsLeft = quota.remaining;
        oddsUsed = quota.used;
        baseSpent += quota.last ?? config.oddsApi.creditsPerBaseCall;
        const candidates = events.map((e) => ({ id: e.id, home: e.home_team, away: e.away_team, commence: e.commence_time, raw: e }));
        for (const fixture of leagueFixtures) {
          const hit = matchFixtureToEvent({ home: fixture.home.name, away: fixture.away.name, kickoff: fixture.kickoff }, candidates);
          if (!hit) {
            unmatched.push(`${fixture.home.name} vs ${fixture.away.name} (${league.code})`);
            continue;
          }
          eventByFixture.set(fixture.fixtureId, { event: hit.event.raw, sportKey: league.oddsKey });
          quotesByFixture.set(fixture.fixtureId, normaliseEventQuotes(hit.event.raw));
        }
        log(`  ${league.code}: ${events.length} odds events, credits left ${oddsCreditsLeft}`);
      } catch (error) {
        notes.push(`odds for ${league.name} unavailable: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (unmatched.length > 0) {
      notes.push(`${unmatched.length} fixtures had no matching odds event`);
      for (const u of unmatched) log(`  unmatched fixture: ${u}`);
    }

    // ---- league baselines: pooled from the research rows we have, merged with the cache ----------------
    const researchByFixture = new Map<string, ResearchResult>();
    const buildBaselines = async () => {
      const out = new Map<string, LeagueBaselines>();
      for (const code of new Set(selected.map((f) => f.leagueCode))) {
        const rows: StatRow[] = [];
        for (const f of selected) {
          if (f.leagueCode !== code) continue;
          const r = researchByFixture.get(f.fixtureId);
          if (r) rows.push(...r.homeRows, ...r.awayRows);
        }
        const tables = tablesByLeague.get(code);
        const pooled = poolBaselines(rows, tables ? { home: tables.home, away: tables.away } : null);
        const cacheKey = `apex:baseline:${code}`;
        const stored = await getCached<LeagueBaselines>(cacheKey);
        if (stored) {
          for (const stat of STAT_KEYS) if (stored[stat] && stored[stat].n > pooled[stat].n && stat !== 'goals') pooled[stat] = stored[stat];
        }
        await setCached(cacheKey, pooled, CACHE_TTL_SECONDS.baselines);
        out.set(code, pooled);
      }
      return out;
    };
    let baselinesByLeague = await buildBaselines();

    const analyseFixture = (fixture: FixtureInfo, extra: { research: ResearchResult | null; soft: SoftFactors | null; previous: Map<string, number>; quotes?: NormQuote[] | null }): MatchReport => {
      const tables = tablesByLeague.get(fixture.leagueCode);
      const homeRow: StandingRow | undefined = tables?.total.find((r) => r.team.id === fixture.home.id);
      const awayRow: StandingRow | undefined = tables?.total.find((r) => r.team.id === fixture.away.id);
      return analyse({
        fixture,
        homeRow,
        awayRow,
        tables,
        research: extra.research,
        soft: extra.soft,
        baselines: baselinesByLeague.get(fixture.leagueCode)!,
        quotes: extra.quotes === undefined ? (quotesByFixture.get(fixture.fixtureId) ?? null) : extra.quotes,
        oddsEventId: eventByFixture.get(fixture.fixtureId)?.event.id ?? null,
        previousOdds: extra.previous,
        aiOn: options.ai,
        researchOn: options.research,
      });
    };

    // ---- v7 gate + shortlist: rank gated matches by market chance, before research/Claude --------------
    await progress(20, 'gate and shortlist');
    const prelimGate = selected
      .map((fixture) => ({ fixture, gateBest: gateBest(analyseFixture(fixture, { research: null, soft: null, previous: new Map() }).lines) }))
      .filter((x): x is { fixture: FixtureInfo; gateBest: LadderLine } => x.gateBest !== null)
      .sort(byMarketChance);
    const shortlist = prelimGate.slice(0, config.v7.shortlistSize);
    const shortlistIds = new Set(shortlist.map((x) => x.fixture.fixtureId));
    log(`  gate: ${prelimGate.length} of ${selected.length} matches cleared market chance 65%+ / odds 1.25-1.60; shortlist ${shortlist.length}`);
    if (prelimGate.length === 0) notes.push('no match cleared the market gate (market chance 65%+, odds 1.25-1.60) this run');

    // ---- S3 research: only the shortlisted matches -------------------------
    await progress(25, 'S3 researching matches');
    let tavilyCredits = 0;
    const researchTargets = shortlistIds;
    const geminiUsage = { inputTokens: 0, outputTokens: 0, models: new Set<string>() };
    if (replayOn()) {
      notes.push('fixtures replay: no saved Tavily or Gemini response, so no match has research');
    } else if (options.research) {
      const smoke = await smokeTestResearch();
      calls.gemini += 1;
      if (!smoke.ok) {
        notes.push(`research off: ${smoke.detail}`);
        log(`  research smoke test FAILED: ${smoke.detail}`);
      } else {
        log(`  research smoke test ok: ${smoke.detail}`);
        const prelim = shortlist.map((x) => ({ fixture: x.fixture }));
        log(`  researching the ${prelim.length} shortlisted matches (the rest run on API data, labelled no research)`);
        const today = new Date();
        const researchDeadline = Date.now() + config.engine.researchBudgetMinutes * 60_000;
        let researchFailures = 0;
        // one match at a time: three at once burst past the free tier's per-minute token limit (429)
        await mapLimit(prelim, 1, async ({ fixture }) => {
          const cacheKey = `apex:research:${fixture.fixtureId}`;
          const hit = await getCached<ResearchResult>(cacheKey);
          if (hit) {
            researchByFixture.set(fixture.fixtureId, hit);
            return;
          }
          if (Date.now() > researchDeadline) return;
          if (calls.gemini >= config.v7.caps.geminiCalls || tavilyCredits + 4 > config.v7.caps.tavilyCredits) return;
          calls.gemini += 1;
          try {
            const { result, cost } = await researchMatch(fixture, today, smoke.model ?? undefined, researchDeadline);
            tavilyCredits += cost.tavilyCredits;
            geminiUsage.inputTokens += cost.inputTokens;
            geminiUsage.outputTokens += cost.outputTokens;
            if (cost.model) geminiUsage.models.add(cost.model);
            costs.gemini += estimateGeminiUsd(cost);
            researchByFixture.set(fixture.fixtureId, result);
            await setCached(cacheKey, result, config.engine.researchCacheHours * 3600);
          } catch (error) {
            researchFailures += 1;
            const cost = (error as { cost?: GeminiCost }).cost;
            if (cost) {
              tavilyCredits += cost.tavilyCredits;
              geminiUsage.inputTokens += cost.inputTokens;
              geminiUsage.outputTokens += cost.outputTokens;
            }
            log(`  research failed for ${fixture.home.name} vs ${fixture.away.name}: ${error instanceof Error ? error.message : error}`);
          }
        });
        if (researchFailures > 0) notes.push(`${researchFailures} researched matches have no research (Tavily or Gemini failed)`);
        if (Date.now() > researchDeadline) notes.push(`research time budget (${config.engine.researchBudgetMinutes} min) reached - the rest run without research`);
        if (calls.gemini >= config.v7.caps.geminiCalls) notes.push('Gemini call cap reached - the rest run without research');
        if (tavilyCredits + 4 > config.v7.caps.tavilyCredits) notes.push(`Tavily credit cap (${config.v7.caps.tavilyCredits}) reached - the rest run without research`);
        log(`  research done: ${researchByFixture.size} matches, ${tavilyCredits} Tavily credits, models ${[...geminiUsage.models].join(', ') || 'none'}`);
      }
    } else {
      notes.push('research skipped (--no-research)');
    }
    baselinesByLeague = await buildBaselines();

    // ---- previous odds snapshots (line movement) ------------------------------------------------------
    const previousOdds = new Map<string, number>();
    if (db && selected.length > 0) {
      const data = await pageAll((from, to) =>
        db
          .from('odds_snapshots')
          .select('fixture_id, market, line, side, odds, taken_at')
          .in('fixture_id', selected.map((f) => f.fixtureId))
          .order('taken_at', { ascending: false })
          .range(from, to),
      ).catch(() => []);
      for (const row of data) {
        const key = `${row.fixture_id}|${lineKey(row.market as string, row.line === null ? null : Number(row.line), row.side as string)}`;
        if (!previousOdds.has(key)) previousOdds.set(key, Number(row.odds));
      }
    }

    // ---- S5A soft factors: Gemini scored them inside the S3 call; Claude only fills a gap ----------------
    await progress(45, 'S5A soft factors');
    const softByFixture = new Map<string, SoftFactors>();
    for (const [fixtureId, r] of researchByFixture) if (r.soft) softByFixture.set(fixtureId, r.soft);
    const geminiSoft = softByFixture.size;
    if (options.ai && !replayOn()) {
      // a researched match with no Gemini read (every model failed, or the reply had no usable scores)
      const gaps = selected.filter((f) => researchTargets.has(f.fixtureId) && !softByFixture.has(f.fixtureId));
      // keep the verdict calls' share of the Claude cap untouched
      const fallbackBudget = Math.max(0, config.v7.caps.claudeCalls - config.v7.shortlistSize);
      await mapLimit(gaps.slice(0, fallbackBudget), 3, async (fixture) => {
        if (calls.claude >= fallbackBudget || overBudget()) return;
        const tables = tablesByLeague.get(fixture.leagueCode);
        const homeRow = tables?.total.find((r) => r.team.id === fixture.home.id);
        const awayRow = tables?.total.find((r) => r.team.id === fixture.away.id);
        const research = researchByFixture.get(fixture.fixtureId) ?? null;
        const baselines = baselinesByLeague.get(fixture.leagueCode)!;
        const baseModel = buildMatchModel({ homeRows: research?.homeRows ?? [], awayRows: research?.awayRows ?? [], homeTableRow: homeRow, awayTableRow: awayRow, baselines, shifts: { home: {}, away: {} } });
        calls.claude += 1;
        try {
          const out = await getSoftFactors(softFactorsDataBlock({ fixture, model: baseModel, baselines, research, homeTable: homeRow, awayTable: awayRow }), claudeCost);
          softByFixture.set(fixture.fixtureId, {
            home: out.home.map((f) => ({ factor: f.factor, score: f.score, evidence: f.evidence, stats: f.stats })),
            away: out.away.map((f) => ({ factor: f.factor, score: f.score, evidence: f.evidence, stats: f.stats })),
            volatility: out.volatility,
          });
        } catch (error) {
          log(`  soft factors (Claude fallback) failed for ${fixture.home.name} vs ${fixture.away.name}: ${error instanceof Error ? error.message : error}`);
        }
        costs.claude = estimateClaudeUsd(claudeCost);
      });
      const filled = softByFixture.size - geminiSoft;
      if (gaps.length > 0) notes.push(`${gaps.length} researched matches had no Gemini soft-factor read; Claude filled ${filled}`);
      log(`  soft factors: ${geminiSoft} from Gemini, ${filled} from the Claude fallback`);
    } else if (!options.ai) {
      notes.push('AI skipped (--no-ai)');
    }

    await progress(65, 'S4 stat models and S6 ladder');
    let extraSpent = 0;
    const reports: MatchReport[] = selected.map((fixture) => {
      const tables = tablesByLeague.get(fixture.leagueCode);
      const homeRow: StandingRow | undefined = tables?.total.find((r) => r.team.id === fixture.home.id);
      const awayRow: StandingRow | undefined = tables?.total.find((r) => r.team.id === fixture.away.id);
      return analyse({ fixture, homeRow, awayRow, tables, research: researchByFixture.get(fixture.fixtureId) ?? null, soft: softByFixture.get(fixture.fixtureId) ?? null, baselines: baselinesByLeague.get(fixture.leagueCode)!, quotes: quotesByFixture.get(fixture.fixtureId) ?? null, oddsEventId: eventByFixture.get(fixture.fixtureId)?.event.id ?? null, previousOdds, aiOn: options.ai, researchOn: options.research });
    });

    // ---- extra markets for the top matches, only while the monthly forecast allows ------------------------
    if (options.extraMarkets && oddsUsed !== null && oddsCreditsLeft !== null) {
      const futureBase = scheduledRunsLeftThisMonth(now) * leagues.length * config.oddsApi.creditsPerBaseCall;
      const ranked = reports.filter((r) => r.oddsEventId && r.best).sort((a, b) => b.best!.pFinal - a.best!.pFinal).slice(0, config.oddsApi.extraTopMatches);
      // The run's credit target minus what the base calls cost is the extras budget,
      // shared out one market at a time in priority order (see EXTRA_MARKETS).
      const budget = Math.max(0, config.oddsApi.runCreditTarget - baseSpent);
      const perMatch = ranked.map((_, i) => Math.min(EXTRA_MARKETS.length, Math.floor(budget / Math.max(1, ranked.length)) + (i < budget % Math.max(1, ranked.length) ? 1 : 0)));
      for (const [i, r] of ranked.entries()) {
        const entry = eventByFixture.get(r.fixture.fixtureId);
        if (!entry || perMatch[i] === 0) continue;
        const markets = EXTRA_MARKETS.slice(0, perMatch[i]);
        const forecast = (oddsUsed ?? 0) + futureBase + extraSpent;
        // the guard only ever stops the extras; the run itself carries on without them
        if (forecast + markets.length > config.oddsApi.extraMarketsForecastCeiling) {
          notes.push(`extra markets stopped: month forecast ${forecast} credits would pass ${config.oddsApi.extraMarketsForecastCeiling}`);
          break;
        }
        try {
          const { event, quota } = await fetchEventMarkets(entry.sportKey, entry.event.id, markets);
          oddsCreditsLeft = quota.remaining;
          extraSpent += quota.last ?? markets.length;
          if (event) {
            const merged = [...(quotesByFixture.get(r.fixture.fixtureId) ?? []), ...normaliseEventQuotes(event)];
            quotesByFixture.set(r.fixture.fixtureId, merged);
            const rebuilt = analyse({ fixture: r.fixture, homeRow: tablesByLeague.get(r.fixture.leagueCode)?.total.find((x) => x.team.id === r.fixture.home.id), awayRow: tablesByLeague.get(r.fixture.leagueCode)?.total.find((x) => x.team.id === r.fixture.away.id), tables: tablesByLeague.get(r.fixture.leagueCode), research: r.research, soft: r.softFactors, baselines: baselinesByLeague.get(r.fixture.leagueCode)!, quotes: merged, oddsEventId: r.oddsEventId, previousOdds, aiOn: options.ai, researchOn: options.research });
            Object.assign(r, rebuilt);
          }
        } catch (error) {
          notes.push(`extra markets failed for ${r.fixture.home.name} vs ${r.fixture.away.name}: ${error instanceof Error ? error.message : error}`);
        }
      }
      if (extraSpent > 0) log(`  extra markets spent ${extraSpent} credits, ${oddsCreditsLeft} left`);
    }

    // ---- v7 gate (final, post-research) + votes helper ------------------------------------------------
    for (const r of reports) {
      r.gatedLines = gatedLines(r.lines);
      r.gateBestLine = gateBest(r.lines);
      r.topGated = [...r.gatedLines].sort((a, b) => b.pFinal - a.pFinal).slice(0, 3);
    }
    const gatedReports = reports.filter((r) => r.gateBestLine !== null);

    function finalizeVerdict(r: MatchReport) {
      const picked = r.topGated[r.verdict!.lineIndex] ?? r.gateBestLine;
      r.pickedLine = picked;
      if (!picked) return;
      const favourite = favouriteOf(r.lines, r.fixture.home.name, r.fixture.away.name);
      const tables = tablesByLeague.get(r.fixture.leagueCode);
      const homeRow = tables?.total.find((x) => x.team.id === r.fixture.home.id);
      const awayRow = tables?.total.find((x) => x.team.id === r.fixture.away.id);
      const tags = trapTags({
        leagueCode: r.fixture.leagueCode,
        home: r.fixture.home.name,
        away: r.fixture.away.name,
        homeRow,
        awayRow,
        totalTeams: tables?.total.length ?? 0,
        favouriteTeam: favourite,
        kickoff: r.fixture.kickoff,
        allFixtures: fixtures,
        sixPointerBottomN: config.v7.sixPointerBottomN,
        congestionDays: config.v7.congestionDays,
      });
      const edge = edgeVote(r.fixture.leagueCode, r.fixture.home.name, r.fixture.away.name, r.lines);
      const vote = computeVotes(picked, tags, edge);
      r.trapTagsFound = tags;
      r.votes = vote.votes;
      r.isEdge = r.verdict!.verdict === 'BET' && edge;
      if (r.verdict!.verdict === 'BET') r.verdict!.stake = stakeForVotes(vote.votes);
    }

    // ---- S5B verdict: only the shortlist; everything else gated is an automatic SKIP ------------------
    await progress(80, 'S5B verdicts');
    const verdictTargets = gatedReports.filter((r) => shortlistIds.has(r.fixture.fixtureId));
    const outsideShortlist = gatedReports.filter((r) => !shortlistIds.has(r.fixture.fixtureId));
    for (const r of outsideShortlist) {
      r.verdict = outsideShortlistVerdict();
      r.labels.push('outside shortlist (top 20 by market chance), no Claude review');
      finalizeVerdict(r);
    }
    await mapLimit(verdictTargets, 4, async (r) => {
      const noAi = aiUnavailableVerdict();
      const saved = replayData()?.claude[r.fixture.fixtureId] as Verdict | undefined;
      if (replayOn()) {
        const v = saved ?? noAi;
        r.verdict = gateVerdict(v, r.topGated[Math.min(v.lineIndex, r.topGated.length - 1)]);
        if (!saved) r.labels.push('code verdict');
        finalizeVerdict(r);
        return;
      }
      if (!options.ai || calls.claude >= config.v7.caps.claudeCalls || overBudget()) {
        r.verdict = noAi;
        r.labels.push('code verdict');
        finalizeVerdict(r);
        return;
      }
      calls.claude += 1;
      try {
        const out = await getVerdict(verdictDataBlock({ fixture: r.fixture, softFactors: r.softFactors, research: r.research, top: r.topGated, labels: r.labels, dataConfidence: r.dataConfidence }), claudeCost);
        const bet = out.verdict === 'BET';
        r.verdict = { verdict: out.verdict, stake: 0, reasons: out.reasons, caseAgainst: out.case_against, confidence: out.confidence, skipReason: bet ? null : (out.skip_reason ?? null), lineIndex: Math.min(out.line_index, r.topGated.length - 1), source: 'claude' };
        r.verdict = gateVerdict(r.verdict, r.topGated[r.verdict.lineIndex]);
      } catch (error) {
        log(`  verdict failed for ${r.fixture.home.name} vs ${r.fixture.away.name}: ${error instanceof Error ? error.message : error}`);
        r.verdict = noAi;
        r.labels.push('code verdict');
      }
      costs.claude = estimateClaudeUsd(claudeCost);
      finalizeVerdict(r);
    });
    costs.claude = estimateClaudeUsd(claudeCost);
    if (overBudget()) notes.push(`AI spend hard stop ($${config.v7.caps.hardStopUsd}) reached - remaining matches finished without AI`);
    if (calls.claude >= config.v7.caps.claudeCalls) notes.push('Claude call cap reached');

    const counts = {
      fixtures: scanned,
      modelled: reports.length,
      withOdds: reports.filter((r) => r.hasOdds).length,
      withResearch: reports.filter((r) => r.research).length,
      gated: gatedReports.length,
      bets: reports.filter((r) => r.verdict?.verdict === 'BET').length,
      skips: reports.filter((r) => r.verdict?.verdict === 'SKIP').length,
    };

    const report: RunReport = { runId, trigger: options.trigger, window, matches: reports, notes, costs, calls, oddsCreditsLeft, counts };

    // ---- S7 persist ------------------------------------------------------------------------------------------
    if (db && runId) {
      await progress(92, 'S7 saving');
      await persist(db, runId, report, quotesByFixture, eventByFixture);
      await db
        .from('runs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          scanned_count: scanned,
          entered_count: reports.length,
          dropped_count: Math.max(0, scanned - reports.length),
          cost_gemini: costs.gemini,
          cost_claude: costs.claude,
          cost_usd: costs.gemini + costs.claude,
          odds_credits_left: oddsCreditsLeft,
          progress_pct: 100,
          progress_stage: 'Done',
          summary: { engine: 'v7', counts, notes, calls, usage: { claude: { ...claudeCost, usd: costs.claude, model: config.anthropic.model }, gemini: { inputTokens: geminiUsage.inputTokens, outputTokens: geminiUsage.outputTokens, models: [...geminiUsage.models], usd: costs.gemini }, tavilyCredits, oddsCredits: { base: baseSpent, extras: extraSpent, left: oddsCreditsLeft } }, window: { from: window.from.toISOString(), to: window.to.toISOString() } },
        })
        .eq('id', runId);
    }
    await progress(100, 'Done');
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (db && runId) {
      await db.from('runs').update({ status: 'failed', completed_at: new Date().toISOString(), error: message, progress_stage: 'Failed', cost_gemini: costs.gemini, cost_claude: costs.claude, cost_usd: costs.gemini + costs.claude }).eq('id', runId).then(() => undefined, () => undefined);
    }
    throw error;
  }
}

// Provider market keys requested on /events/{id}/odds, in priority order, 1 credit each per
// event. Probed live 2026-11-29: all three return books. Dropped: double_chance and draw_no_bet
// (the ladder derives both from the 1X2 consensus, so they would cost credits for nothing),
// and totals_corners (invalid key). alternate_totals comes first because it
// prices the 0.5, 1.5, 3.5 and 4.5 lines the base totals market skips.
const EXTRA_MARKETS = ['alternate_totals', 'btts', 'team_totals'];

// S4 + S6 for one match. Pure given its inputs.
function analyse(input: {
  fixture: FixtureInfo;
  homeRow: StandingRow | undefined;
  awayRow: StandingRow | undefined;
  tables: LeagueTables | undefined;
  research: ResearchResult | null;
  soft: SoftFactors | null;
  baselines: LeagueBaselines;
  quotes: NormQuote[] | null;
  oddsEventId: string | null;
  previousOdds: Map<string, number>;
  aiOn: boolean;
  researchOn: boolean;
}): MatchReport {
  const { fixture, homeRow, awayRow, research, soft, baselines, quotes, previousOdds } = input;
  const model = buildMatchModel({ homeRows: research?.homeRows ?? [], awayRows: research?.awayRows ?? [], homeTableRow: homeRow, awayTableRow: awayRow, baselines, shifts: shiftsFromSoftFactors(soft) });
  const consensus = quotes ? buildConsensus(quotes) : new Map<string, Consensus>();
  const raw = generateLadder(model, fixture.home.name, fixture.away.name);
  const lines = blendLines(raw, consensus);

  for (const line of lines) {
    const prev = previousOdds.get(`${fixture.fixtureId}|${lineKey(line.market, line.line, line.side)}`) ?? null;
    if (detectLineMove(prev, line.odds, line.pBookie)) line.labels.push('line moved');
  }
  const { best, top } = pickBest(lines);

  const labels: string[] = [];
  if (research) labels.push('web data');
  else if (input.researchOn) labels.push('no research');
  if (!quotes) labels.push('no odds');
  if ((soft && soft.volatility.score >= 2) || research?.derby) labels.push('volatile');
  if (input.aiOn && !soft && research) labels.push('no soft-factor read');

  let confidence = 100;
  if (!research) confidence -= 35;
  else {
    if (research.homeRows.length < 5) confidence -= 8;
    if (research.awayRows.length < 5) confidence -= 8;
  }
  if (!quotes) confidence -= 15;
  if (!homeRow || !awayRow) confidence -= 10;

  return {
    fixture,
    oddsEventId: input.oddsEventId,
    hasOdds: quotes !== null,
    labels,
    dataConfidence: Math.max(0, confidence),
    research,
    softFactors: soft,
    model,
    lines,
    best,
    top,
    verdict: null,
    consensus,
    gatedLines: [],
    gateBestLine: null,
    topGated: [],
    pickedLine: null,
    votes: null,
    trapTagsFound: [],
    isEdge: false,
  };
}

// ---- persistence ------------------------------------------------------------------------------

type AdminDb = NonNullable<ReturnType<typeof createAdminClient>>;

async function insertChunked(db: AdminDb, table: string, rows: Record<string, unknown>[], size = 400) {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await db.from(table).insert(rows.slice(i, i + size));
    if (error) throw new Error(`saving ${table} failed: ${error.message}`);
  }
}

async function persist(db: AdminDb, runId: string, report: RunReport, quotesByFixture: Map<string, NormQuote[]>, eventByFixture: Map<string, { event: OddsEvent; sportKey: string }>) {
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
    research: m.research,
    soft_factors: m.softFactors,
    model: m.model ? { lambda: m.model.lambda, phi: m.model.phi, nUsed: m.model.nUsed, shifts: m.model.shifts } : null,
    volatility_labels: m.labels,
    data_confidence: m.dataConfidence,
  }));
  const { data: inserted, error } = await db.from('matches').insert(matchRows).select('id, external_fixture_id');
  if (error || !inserted) throw new Error(`saving matches failed: ${error?.message ?? 'no rows'}`);
  const idByFixture = new Map(inserted.map((r) => [r.external_fixture_id as string, r.id as string]));

  const lineRows: Record<string, unknown>[] = [];
  for (const m of report.matches) {
    const matchId = idByFixture.get(m.fixture.fixtureId);
    if (!matchId) continue;
    const eligibleRank = new Map<LadderLine, number>();
    [...m.lines].sort((a, b) => b.pFinal - a.pFinal).forEach((l, i) => eligibleRank.set(l, i + 1));
    const chosen = m.pickedLine;
    for (const l of m.lines) {
      const isChosen = chosen === l;
      lineRows.push({
        run_id: runId,
        match_id: matchId,
        market: l.market,
        line: l.line,
        side: l.side,
        label: l.label,
        p_apex: Number(l.pApex.toFixed(5)),
        p_bookie: l.pBookie === null ? null : Number(l.pBookie.toFixed(5)),
        p_final: Number(l.pFinal.toFixed(5)),
        odds: l.odds,
        book: l.book,
        breakeven: l.breakEven === null ? null : Number(l.breakEven.toFixed(5)),
        is_best: m.best === l,
        rank_in_match: eligibleRank.get(l) ?? null,
        tier: l.tier,
        verdict: isChosen ? m.verdict!.verdict : null,
        stake: isChosen ? m.verdict!.stake : null,
        reasons: isChosen ? { reasons: m.verdict!.reasons, case_against: m.verdict!.caseAgainst, confidence: m.verdict!.confidence, skip_reason: m.verdict!.skipReason, source: m.verdict!.source } : null,
        labels: l.labels,
        is_pick: isChosen,
        is_edge: isChosen && m.isEdge,
        votes: isChosen ? m.votes : null,
        trap_tags: isChosen ? m.trapTagsFound : [],
      });
    }
  }
  await insertChunked(db, 'lines', lineRows);

  const snapshotRows: Record<string, unknown>[] = [];
  for (const m of report.matches) {
    for (const c of m.consensus.values()) {
      snapshotRows.push({ run_id: runId, fixture_id: m.fixture.fixtureId, league: m.fixture.leagueCode, market: c.market, line: c.line, side: c.side, odds: c.bestOdds, odds_median: Number(c.medianOdds.toFixed(2)), n_books: c.nBooks, book: c.bestBook });
    }
  }
  void quotesByFixture;
  void eventByFixture;
  await insertChunked(db, 'odds_snapshots', snapshotRows, 800);
}
