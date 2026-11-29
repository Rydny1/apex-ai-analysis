// Odds client: the-odds-api. One call per league per run (region eu, markets
// h2h,totals,spreads = 3 credits), plus optional /events/{id}/odds calls for the
// top matches while the monthly forecast allows. Quota comes from the response
// headers (x-requests-remaining / -used / -last), which is the only number that
// can be trusted: v4 kept its own day counter and it was wrong.
import type { z } from 'zod';
import { config } from '../config';
import { devigImpliedProbabilities } from '../engine/pipeline/devig';
import { replayData } from '../engine/replay';
import { oddsApiEventSchema, oddsApiResponseSchema } from './schemas';

export type OddsEvent = z.infer<typeof oddsApiEventSchema>;

export interface OddsQuota {
  remaining: number | null;
  used: number | null;
  last: number | null; // credits the last call cost
}

function readQuota(headers: Headers): OddsQuota {
  const num = (name: string) => {
    const raw = headers.get(name);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  return { remaining: num('x-requests-remaining'), used: num('x-requests-used'), last: num('x-requests-last') };
}

async function oddsGet(path: string, params: Record<string, string>): Promise<{ json: unknown; quota: OddsQuota }> {
  const url = new URL(`${config.oddsApi.baseUrl}${path}`);
  url.searchParams.set('apiKey', config.oddsApi.apiKey);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const quota = readQuota(response.headers);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    // never echo the URL: it carries the api key
    throw new Error(`the-odds-api ${path} failed: ${response.status} ${body.slice(0, 160)}`);
  }
  return { json: await response.json(), quota };
}

// Base call: every upcoming event of one league with h2h/totals/spreads.
export async function fetchLeagueEvents(sportKey: string): Promise<{ events: OddsEvent[]; quota: OddsQuota }> {
  const saved = replayData();
  if (saved) return { events: oddsApiResponseSchema.parse(saved.oddsEvents[sportKey] ?? []), quota: { remaining: 999, used: 0, last: 0 } };
  const { json, quota } = await oddsGet(`/sports/${sportKey}/odds`, {
    regions: config.oddsApi.regions,
    markets: config.oddsApi.baseMarkets,
    oddsFormat: 'decimal',
  });
  return { events: oddsApiResponseSchema.parse(json), quota };
}

// Extra markets for one event. Cost = unique markets actually returned x regions.
export async function fetchEventMarkets(sportKey: string, eventId: string, markets: string[]): Promise<{ event: OddsEvent | null; quota: OddsQuota }> {
  // replay has no per-event extra-market responses, and must never spend a credit
  if (replayData()) return { event: null, quota: { remaining: 999, used: 0, last: 0 } };
  const { json, quota } = await oddsGet(`/sports/${sportKey}/events/${eventId}/odds`, {
    regions: config.oddsApi.regions,
    markets: markets.join(','),
    oddsFormat: 'decimal',
  });
  const parsed = oddsApiEventSchema.safeParse(json);
  return { event: parsed.success ? parsed.data : null, quota };
}

// --- normalised quotes ---------------------------------------------------------

export interface NormQuote {
  market: string; // 1X2 DC DNB AH OU TT_HOME TT_AWAY BTTS CRN_OU CRN_TT_HOME ... (see ladder.ts)
  line: number | null;
  side: string;
  groupKey: string; // quotes sharing a groupKey + bookmaker form one complete market (de-vigged together)
  odds: number;
  book: string;
}

export function lineKey(market: string, line: number | null, side: string): string {
  return `${market}|${line === null ? '' : line}|${side}`;
}

function teamTotalMarket(prefix: string, description: string | undefined, home: string, away: string): string | null {
  if (!description) return null;
  if (description === home) return `${prefix}_HOME`;
  if (description === away) return `${prefix}_AWAY`;
  return null;
}

// Maps one provider market to our market ids. Unknown markets return no quotes
// (they are ignored, never guessed at).
function normaliseMarket(event: OddsEvent, book: string, market: { key: string; outcomes: { name: string; price: number; point?: number; description?: string }[] }): NormQuote[] {
  const home = event.home_team;
  const away = event.away_team;
  const key = market.key;
  const out: NormQuote[] = [];
  const push = (m: string, line: number | null, side: string, group: string, odds: number) => {
    if (odds > 1) out.push({ market: m, line, side, groupKey: group, odds, book });
  };

  const family = key.includes('corners') ? 'CRN' : key.includes('cards') ? 'CRD' : key.includes('shots') ? 'SOT' : key.includes('fouls') ? 'FOUL' : null;

  for (const o of market.outcomes) {
    const lower = o.name.toLowerCase();
    if (key === 'h2h') {
      const side = o.name === home ? 'home' : o.name === away ? 'away' : lower === 'draw' ? 'draw' : null;
      if (side) push('1X2', null, side, '1X2', o.price);
    } else if (key === 'totals' || key === 'alternate_totals') {
      if ((lower === 'over' || lower === 'under') && o.point !== undefined) push('OU', o.point, lower, `OU|${o.point}`, o.price);
    } else if (key === 'spreads' || key === 'alternate_spreads') {
      if (o.point === undefined) continue;
      if (o.name === home) push('AH', o.point, 'home', `AH|${Math.abs(o.point)}`, o.price);
      else if (o.name === away) push('AH', o.point, 'away', `AH|${Math.abs(o.point)}`, o.price);
    } else if (key === 'btts') {
      if (lower === 'yes' || lower === 'no') push('BTTS', null, lower, 'BTTS', o.price);
    } else if (key === 'draw_no_bet') {
      if (o.name === home) push('DNB', null, 'home', 'DNB', o.price);
      else if (o.name === away) push('DNB', null, 'away', 'DNB', o.price);
    } else if (key === 'double_chance') {
      const hasHome = o.name.includes(home);
      const hasAway = o.name.includes(away);
      const hasDraw = lower.includes('draw');
      if (hasHome && hasDraw) push('DC', null, '1X', 'DC', o.price);
      else if (hasAway && hasDraw) push('DC', null, 'X2', 'DC', o.price);
      else if (hasHome && hasAway) push('DC', null, '12', 'DC', o.price);
    } else if (key === 'team_totals' || key === 'alternate_team_totals') {
      const m = teamTotalMarket('TT', o.description, home, away);
      if (m && (lower === 'over' || lower === 'under') && o.point !== undefined) push(m, o.point, lower, `${m}|${o.point}`, o.price);
    } else if (family && key.startsWith('alternate_totals') || (family && key.startsWith('totals'))) {
      if ((lower === 'over' || lower === 'under') && o.point !== undefined) push(`${family}_OU`, o.point, lower, `${family}_OU|${o.point}`, o.price);
    } else if (family && key.includes('team_totals')) {
      const m = teamTotalMarket(`${family}_TT`, o.description, home, away);
      if (m && (lower === 'over' || lower === 'under') && o.point !== undefined) push(m, o.point, lower, `${m}|${o.point}`, o.price);
    }
  }
  return out;
}

export function normaliseEventQuotes(event: OddsEvent): NormQuote[] {
  const quotes: NormQuote[] = [];
  for (const bookmaker of event.bookmakers) {
    for (const market of bookmaker.markets) quotes.push(...normaliseMarket(event, bookmaker.title, market));
  }
  return quotes;
}

// --- consensus -----------------------------------------------------------------

export interface Consensus {
  market: string;
  line: number | null;
  side: string;
  pBookie: number | null; // median across books of the de-vigged probability, 0..1
  bestOdds: number;
  bestBook: string;
  medianOdds: number;
  nBooks: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// Expected number of sides per market group: a group missing a side cannot be
// de-vigged (it would just return the raw, margin-inflated probability).
const GROUP_SIZE: Record<string, number> = { '1X2': 3, DC: 3, DNB: 2, BTTS: 2 };

function expectedGroupSize(groupKey: string): number {
  const base = groupKey.split('|')[0];
  return GROUP_SIZE[base] ?? 2;
}

export function buildConsensus(rawQuotes: NormQuote[]): Map<string, Consensus> {
  // The same line can arrive twice (totals and alternate_totals both carry 2.5, and extra-market
  // calls are merged onto the base quotes). One quote per book and line, or a two-sided market
  // looks four-sided and is never de-vigged.
  const seen = new Set<string>();
  const quotes = rawQuotes.filter((q) => {
    const key = `${q.book}||${lineKey(q.market, q.line, q.side)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // per book + group -> its quotes, so de-vigging uses one book's complete market
  const perBookGroup = new Map<string, NormQuote[]>();
  for (const q of quotes) {
    const key = `${q.book}||${q.groupKey}`;
    const list = perBookGroup.get(key) ?? [];
    list.push(q);
    perBookGroup.set(key, list);
  }

  const probsByLine = new Map<string, number[]>();
  for (const group of perBookGroup.values()) {
    if (group.length !== expectedGroupSize(group[0].groupKey)) continue;
    const devigged = devigImpliedProbabilities(group.map((q) => q.odds));
    group.forEach((q, i) => {
      const key = lineKey(q.market, q.line, q.side);
      const list = probsByLine.get(key) ?? [];
      list.push(devigged[i] / 100);
      probsByLine.set(key, list);
    });
  }

  const oddsByLine = new Map<string, NormQuote[]>();
  for (const q of quotes) {
    const key = lineKey(q.market, q.line, q.side);
    const list = oddsByLine.get(key) ?? [];
    list.push(q);
    oddsByLine.set(key, list);
  }

  const result = new Map<string, Consensus>();
  for (const [key, list] of oddsByLine) {
    const best = list.reduce((a, b) => (b.odds > a.odds ? b : a));
    const probs = probsByLine.get(key);
    result.set(key, {
      market: best.market,
      line: best.line,
      side: best.side,
      pBookie: probs && probs.length > 0 ? median(probs) : null,
      bestOdds: best.odds,
      bestBook: best.book,
      medianOdds: median(list.map((q) => q.odds)),
      nBooks: list.length,
    });
  }
  return result;
}
