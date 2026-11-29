// S3 Research. One Gemini call per match, grounded with Google Search, asked for
// RAW per-match rows (never averages - code computes those). The reply is JSON text,
// validated with Zod, then cleaned: rows from other seasons, impossible values and
// duplicates are dropped before any number reaches the stat models.
import { z } from 'zod';
import { config } from '../config';
import type { FixtureInfo, Injury, ResearchResult, StatKey, StatRow } from './apex-types';

// --- Zod: tolerant of what a search model actually returns ----------------------

const num = z.preprocess((v) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') {
    const n = Number(v.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return v;
}, z.number().nullable());

const rowSchema = z.object({
  date: z.string(),
  competition: z.string().nullish(),
  opponent: z.string(),
  venue: z.string().nullish(),
  goals_for: num.optional(),
  goals_against: num.optional(),
  corners_for: num.optional(),
  corners_against: num.optional(),
  sot_for: num.optional(),
  sot_against: num.optional(),
  yellow_for: num.optional(),
  red_for: num.optional(),
  yellow_against: num.optional(),
  red_against: num.optional(),
  fouls_for: num.optional(),
  fouls_against: num.optional(),
  source_url: z.string().nullish(),
});

const injurySchema = z.object({
  team: z.string(),
  player: z.string(),
  role: z.string().nullish(),
  importance: z.preprocess((v) => (typeof v === 'string' ? Number(v) : v), z.number().min(1).max(3)).catch(2),
  status: z.string().nullish(),
});

const textOrNull = z.string().nullish().transform((v) => (v && v.trim().length > 0 ? v.trim() : null));

export const researchSchema = z.object({
  home_matches: z.array(rowSchema).default([]),
  away_matches: z.array(rowSchema).default([]),
  injuries: z.array(injurySchema).default([]),
  lineup_news: textOrNull,
  manager_situation: textOrNull,
  morale: textOrNull,
  motivation: textOrNull,
  fixture_congestion: textOrNull,
  travel: textOrNull,
  derby: z.boolean().nullish().transform((v) => v === true),
  weather: textOrNull,
  public_betting: textOrNull,
  sources: z.array(z.string()).default([]),
});

export type RawResearch = z.infer<typeof researchSchema>;

// --- cleaning ---------------------------------------------------------------------

// Hard ceilings per team per match. Anything above is a scrape error, not a record.
const MAX_VALUE: Record<StatKey, number> = { goals: 12, corners: 25, sot: 20, cards: 10, fouls: 40 };

// First day of the season a fixture belongs to. Brazil plays a calendar-year
// season; Europe starts around 1 July.
export function seasonStart(leagueCode: string, today: Date): Date {
  const year = today.getUTCFullYear();
  if (leagueCode === 'BSA') return new Date(Date.UTC(year, 0, 1));
  return new Date(Date.UTC(today.getUTCMonth() >= 6 ? year : year - 1, 6, 1));
}

function pairOk(stat: StatKey, forValue: number | null | undefined, againstValue: number | null | undefined): { for: number; against: number } | null {
  if (forValue === null || forValue === undefined || againstValue === null || againstValue === undefined) return null;
  if (!Number.isInteger(forValue) || !Number.isInteger(againstValue)) return null;
  if (forValue < 0 || againstValue < 0) return null;
  if (forValue > MAX_VALUE[stat] || againstValue > MAX_VALUE[stat]) return null;
  return { for: forValue, against: againstValue };
}

function parseVenue(v: string | null | undefined): 'H' | 'A' | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'h' || s === 'home') return 'H';
  if (s === 'a' || s === 'away') return 'A';
  return null;
}

export function cleanRows(rows: z.infer<typeof rowSchema>[], opts: { leagueCode: string; today: Date; kickoff: Date }): { rows: StatRow[]; dropped: number } {
  const start = seasonStart(opts.leagueCode, opts.today);
  const seen = new Set<string>();
  const out: StatRow[] = [];
  let dropped = 0;

  for (const row of rows) {
    const date = new Date(row.date);
    if (Number.isNaN(date.getTime()) || date < start || date >= opts.kickoff || date > opts.today) {
      dropped += 1;
      continue;
    }
    const key = `${row.date.slice(0, 10)}|${row.opponent.trim().toLowerCase()}`;
    if (seen.has(key)) {
      dropped += 1;
      continue;
    }

    const values: StatRow['values'] = {};
    const goals = pairOk('goals', row.goals_for, row.goals_against);
    const corners = pairOk('corners', row.corners_for, row.corners_against);
    const sot = pairOk('sot', row.sot_for, row.sot_against);
    const fouls = pairOk('fouls', row.fouls_for, row.fouls_against);
    const ownCards = row.yellow_for === null || row.yellow_for === undefined ? null : row.yellow_for + (row.red_for ?? 0);
    const oppCards = row.yellow_against === null || row.yellow_against === undefined ? null : row.yellow_against + (row.red_against ?? 0);
    const cards = pairOk('cards', ownCards, oppCards);
    if (goals) values.goals = goals;
    if (corners) values.corners = corners;
    if (sot) values.sot = sot;
    if (cards) values.cards = cards;
    if (fouls) values.fouls = fouls;

    if (Object.keys(values).length === 0) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    out.push({ date: row.date.slice(0, 10), opponent: row.opponent.trim(), venue: parseVenue(row.venue), values, source: row.source_url ?? null });
  }

  // most recent first, last 10
  out.sort((a, b) => b.date.localeCompare(a.date));
  return { rows: out.slice(0, 10), dropped };
}

export function toResearchResult(raw: RawResearch, fixture: FixtureInfo, today: Date): ResearchResult {
  const kickoff = new Date(fixture.kickoff);
  const home = cleanRows(raw.home_matches, { leagueCode: fixture.leagueCode, today, kickoff });
  const away = cleanRows(raw.away_matches, { leagueCode: fixture.leagueCode, today, kickoff });
  const injuries: Injury[] = raw.injuries.map((i) => ({
    team: i.team.toLowerCase().includes(fixture.away.name.toLowerCase().split(' ')[0]) || i.team.toLowerCase() === 'away' ? 'away' : 'home',
    player: i.player,
    role: i.role ?? null,
    importance: Math.min(3, Math.max(1, Math.round(i.importance))) as 1 | 2 | 3,
    status: i.status ?? null,
  }));
  return {
    homeRows: home.rows,
    awayRows: away.rows,
    injuries,
    lineupNews: raw.lineup_news,
    manager: raw.manager_situation,
    morale: raw.morale,
    motivation: raw.motivation,
    congestion: raw.fixture_congestion,
    travel: raw.travel,
    derby: raw.derby,
    weather: raw.weather,
    publicBetting: raw.public_betting,
    sources: raw.sources.slice(0, 12),
    droppedRows: home.dropped + away.dropped,
  };
}

// --- Gemini call --------------------------------------------------------------------

export interface GeminiCost {
  inputTokens: number;
  outputTokens: number;
  searches: number;
}

// Estimates only (the API does not return prices): check the Gemini pricing page
// before trusting the dollar figure. Tokens dominate nothing here, the per-request
// search fee does.
const USD_PER_INPUT_TOKEN = 0.5 / 1_000_000;
const USD_PER_OUTPUT_TOKEN = 3 / 1_000_000;
const USD_PER_GROUNDED_REQUEST = 0.035;

export function estimateGeminiUsd(cost: GeminiCost): number {
  return cost.inputTokens * USD_PER_INPUT_TOKEN + cost.outputTokens * USD_PER_OUTPUT_TOKEN + (cost.searches > 0 ? USD_PER_GROUNDED_REQUEST : 0);
}

async function geminiGrounded(prompt: string, maxOutputTokens: number): Promise<{ text: string; cost: GeminiCost; groundedChunks: number }> {
  const response = await fetch(`${config.gemini.baseUrl}/models/${config.gemini.modelResearch}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': config.gemini.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.2, maxOutputTokens },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { groundingChunks?: unknown[]; webSearchQueries?: string[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  if (!response.ok) throw new Error(`Gemini ${response.status}: ${body.error?.message ?? 'request failed'}`.slice(0, 240));

  const candidate = body.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  return {
    text,
    groundedChunks: candidate?.groundingMetadata?.groundingChunks?.length ?? 0,
    cost: {
      inputTokens: body.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: body.usageMetadata?.candidatesTokenCount ?? 0,
      searches: candidate?.groundingMetadata?.webSearchQueries?.length ?? 1,
    },
  };
}

// 1-call check at the start of a run: model id valid, billing fine, search works.
export async function smokeTestGemini(): Promise<{ ok: boolean; detail: string }> {
  if (!config.gemini.apiKey) return { ok: false, detail: 'GEMINI_API_KEY is not set' };
  try {
    const { text, groundedChunks } = await geminiGrounded('Using Google Search, which team won the most recent Premier League season? Answer in one short sentence.', 256);
    if (!text.trim()) return { ok: false, detail: 'empty reply' };
    return { ok: true, detail: `${config.gemini.modelResearch}, ${groundedChunks} grounding sources` };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('no JSON object in reply');
  return JSON.parse(candidate.slice(start, end + 1));
}

export function buildResearchPrompt(fixture: FixtureInfo, today: Date): string {
  const date = today.toISOString().slice(0, 10);
  return `You are a football data researcher. Today is ${date}. Use Google Search.

Match: ${fixture.home.name} (home) vs ${fixture.away.name} (away), ${fixture.leagueName}, kickoff ${fixture.kickoff}.

Find REAL, per-match data for each team's last 10 competitive matches this season (all competitions). Give raw numbers per match, NOT averages. Skip any match whose numbers you cannot find; never estimate or invent a number. Use null for a single missing stat.

Per match row: date (YYYY-MM-DD), competition, opponent, venue ("H" or "A"), goals_for, goals_against, corners_for, corners_against, sot_for, sot_against (shots on target), yellow_for, red_for, yellow_against, red_against (cards received by this team / by the opponent), fouls_for (fouls committed by this team), fouls_against (fouls committed by the opponent), source_url.

Also find, for THIS match: injuries and suspensions for both teams (team "home" or "away", player, role, importance 1-3 where 3 = key starter), expected lineup news, manager situation, team morale and dressing-room news, motivation context (title race, relegation, European places, cup priority), fixture congestion and rest days, travel, whether it is a derby, extreme weather if any, and public betting percentages if a site publishes them (otherwise null).

Reply with ONE JSON object and nothing else, exactly this shape:
{"home_matches":[...],"away_matches":[...],"injuries":[{"team":"home","player":"","role":"","importance":2,"status":""}],"lineup_news":"","manager_situation":"","morale":"","motivation":"","fixture_congestion":"","travel":"","derby":false,"weather":null,"public_betting":null,"sources":["url"]}`;
}

export async function researchMatch(fixture: FixtureInfo, today: Date): Promise<{ result: ResearchResult; cost: GeminiCost }> {
  const prompt = buildResearchPrompt(fixture, today);
  const totalCost: GeminiCost = { inputTokens: 0, outputTokens: 0, searches: 0 };
  let lastError: unknown;

  // bad JSON = retry once, then give up (the caller labels the match "no research")
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text, cost } = await geminiGrounded(prompt, 12_000);
      totalCost.inputTokens += cost.inputTokens;
      totalCost.outputTokens += cost.outputTokens;
      totalCost.searches += cost.searches;
      const raw = researchSchema.parse(extractJson(text));
      return { result: toResearchResult(raw, fixture, today), cost: totalCost };
    } catch (error) {
      lastError = error;
    }
  }
  const error = new Error(lastError instanceof Error ? lastError.message : String(lastError)) as Error & { cost?: GeminiCost };
  error.cost = totalCost;
  throw error;
}
