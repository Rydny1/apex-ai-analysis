// Primary fixtures/standings client: football-data.org. Free tier is fixtures,
// results and tables only (no lineups, injuries or match stats) but it does cover
// the current season. Limit is 10 requests per minute, so calls are spaced out and
// a 429 waits for the window to reset instead of failing the run.
import { config } from '../config';
import { replayData } from '../engine/replay';
import { cached, CACHE_TTL_SECONDS } from './cache';
import { footballDataOrgMatchesResponseSchema, footballDataOrgStandingsResponseSchema, footballDataOrgStandingRowSchema } from './schemas';
import type { z } from 'zod';

export type StandingRow = z.infer<typeof footballDataOrgStandingRowSchema>;
export interface LeagueTables {
  total: StandingRow[];
  home: StandingRow[];
  away: StandingRow[];
}

let lastCallAt = 0;
const MIN_MS_BETWEEN_CALLS = Math.ceil(60_000 / config.footballDataOrg.requestsPerMinute) + 250;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Calls are serialised through `lastCallAt`: two parallel callers would both read
// the old timestamp and fire together, which is exactly what triggered a 429 in v4.
let queue: Promise<unknown> = Promise.resolve();

function callFootballDataOrg(path: string): Promise<unknown> {
  const run = queue.then(() => doCall(path, 0));
  queue = run.catch(() => undefined);
  return run;
}

async function doCall(path: string, attempt: number): Promise<unknown> {
  const waitMs = Math.max(0, MIN_MS_BETWEEN_CALLS - (Date.now() - lastCallAt));
  if (waitMs > 0) await sleep(waitMs);
  lastCallAt = Date.now();

  const response = await fetch(`${config.footballDataOrg.baseUrl}${path}`, {
    headers: { 'X-Auth-Token': config.footballDataOrg.apiKey },
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 429 && attempt < 3) {
    const resetHeader = Number(response.headers.get('x-requestcounter-reset') ?? response.headers.get('retry-after'));
    const waitSeconds = Number.isFinite(resetHeader) && resetHeader > 0 ? Math.min(resetHeader + 2, 70) : 62;
    console.warn(`[football-data.org] 429 on ${path}, waiting ${waitSeconds}s (attempt ${attempt + 1}/3)`);
    await sleep(waitSeconds * 1000);
    lastCallAt = Date.now();
    return doCall(path, attempt + 1);
  }

  if (!response.ok) {
    throw new Error(`football-data.org request failed: ${response.status} ${response.statusText} (${path})`);
  }

  return response.json();
}

export async function fetchMatches(competitionCode: string, dateFrom: string, dateTo: string) {
  const saved = replayData();
  if (saved) return (saved.matches[competitionCode] ?? []) as Awaited<ReturnType<typeof footballDataOrgMatchesResponseSchema.parse>>['matches'];
  const cacheKey = `football-data-org:matches:${competitionCode}:${dateFrom}:${dateTo}`;
  return cached(cacheKey, CACHE_TTL_SECONDS.lineupsAndOdds, async () => {
    const raw = await callFootballDataOrg(`/competitions/${competitionCode}/matches?dateFrom=${dateFrom}&dateTo=${dateTo}`);
    return footballDataOrgMatchesResponseSchema.parse(raw).matches;
  });
}

// For settlement: the final score of one specific match, by its football-data.org
// match id. Not cached - only ever called once per line, right when settling.
export async function fetchMatchResult(matchId: string): Promise<{ status: string; homeGoals: number | null; awayGoals: number | null }> {
  const raw = (await callFootballDataOrg(`/matches/${matchId}`)) as {
    status: string;
    score: { fullTime: { home: number | null; away: number | null } };
  };
  return { status: raw.status, homeGoals: raw.score.fullTime.home, awayGoals: raw.score.fullTime.away };
}

// Total, home-only and away-only tables in one call. The home/away split is what
// gives the goals model a real league baseline per venue.
export async function fetchLeagueTables(competitionCode: string): Promise<LeagueTables> {
  const saved = replayData();
  if (saved) {
    if (!saved.tables[competitionCode]) throw new Error(`no saved table for ${competitionCode}`);
    return saved.tables[competitionCode] as LeagueTables;
  }
  const cacheKey = `football-data-org:tables:${competitionCode}`;
  return cached(cacheKey, CACHE_TTL_SECONDS.standingsAndResults, async () => {
    const raw = await callFootballDataOrg(`/competitions/${competitionCode}/standings`);
    const parsed = footballDataOrgStandingsResponseSchema.parse(raw);
    const pick = (type: string) => parsed.standings.filter((s) => s.type === type).flatMap((s) => s.table);
    return { total: pick('TOTAL'), home: pick('HOME'), away: pick('AWAY') };
  });
}

export async function fetchStandings(competitionCode: string) {
  return (await fetchLeagueTables(competitionCode)).total;
}
