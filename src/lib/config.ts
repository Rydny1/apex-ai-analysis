// Single source of truth for env-derived config. No other file reads these
// process.env keys directly, and no model id or base URL is hardcoded elsewhere.
//
// Every env value is trimmed: a stray space in .env.local (the odds key had one)
// turns a valid key into a 401 that looks like a dead account.

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

function required(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export interface LeagueConfig {
  code: string; // football-data.org competition code
  name: string;
  oddsKey: string; // the-odds-api sport key (all verified live against GET /v4/sports)
}

// The 9 leagues the runner scans. Order = scan order.
const LEAGUES: LeagueConfig[] = [
  { code: 'PL', name: 'Premier League', oddsKey: 'soccer_epl' },
  { code: 'PD', name: 'La Liga', oddsKey: 'soccer_spain_la_liga' },
  { code: 'SA', name: 'Serie A', oddsKey: 'soccer_italy_serie_a' },
  { code: 'BL1', name: 'Bundesliga', oddsKey: 'soccer_germany_bundesliga' },
  { code: 'FL1', name: 'Ligue 1', oddsKey: 'soccer_france_ligue_one' },
  { code: 'CL', name: 'Champions League', oddsKey: 'soccer_uefa_champs_league' },
  { code: 'DED', name: 'Eredivisie', oddsKey: 'soccer_netherlands_eredivisie' },
  { code: 'PPL', name: 'Primeira Liga', oddsKey: 'soccer_portugal_primeira_liga' },
  { code: 'ELC', name: 'Championship', oddsKey: 'soccer_efl_champ' },
];

export const config = {
  anthropic: {
    apiKey: env('ANTHROPIC_API_KEY'),
    // Verified live against GET /v1/models. Override with ANTHROPIC_MODEL.
    model: env('ANTHROPIC_MODEL') || 'claude-sonnet-5-5',
  },
  gemini: {
    apiKey: env('GEMINI_API_KEY'),
    // Free tier, no Google Search grounding (429). Best free model first; on 429/503 wait,
    // retry once, then fall to the next. GEMINI_MODEL_RESEARCH pins a single model.
    models: env('GEMINI_MODEL_RESEARCH') ? [env('GEMINI_MODEL_RESEARCH')] : ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash'],
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  // Search half of S3 (the pages Gemini reads). Swappable: nothing else imports this.
  tavily: {
    apiKey: env('TAVILY_API_KEY'),
    baseUrl: 'https://api.tavily.com',
  },
  footballDataOrg: {
    apiKey: env('FOOTBALL_DATA_ORG_KEY'),
    baseUrl: 'https://api.football-data.org/v4',
    // 10 req/min on the free tier.
    requestsPerMinute: 10,
  },
  oddsApi: {
    apiKey: env('ODDS_API_KEY'),
    baseUrl: 'https://api.the-odds-api.com/v4',
    monthlyCreditBudget: 500,
    // Extra markets (/events/{id}/odds) only while the month forecast stays under this.
    extraMarketsForecastCeiling: 450,
    // Whole-run target (base + extras). Extras get whatever the base calls leave, for the top matches only.
    runCreditTarget: 40,
    extraTopMatches: 10,
    regions: 'eu',
    baseMarkets: 'h2h,totals,spreads',
    creditsPerBaseCall: 3, // 3 markets x 1 region
  },
  resend: {
    apiKey: env('RESEND_API_KEY'),
    emailTo: env('APEX_EMAIL_TO'),
  },
  // "Run now" button: dispatches the GitHub workflow. The token is a fine-grained PAT
  // (Actions: read and write, this repo only) kept in Vercel env, never in client code.
  github: {
    dispatchToken: env('GITHUB_DISPATCH_TOKEN'),
    repo: env('GITHUB_REPO') || 'Rydny1/apex-ai-analysis',
    workflow: 'apex-run.yml',
    ref: 'master',
    manualRunsPerWeek: 2,
  },
  owner: {
    email: env('APEX_OWNER_EMAIL'),
  },
  // The single account allowed to trigger real runs. Every other signed-in
  // account is a guest and sees demo data - see lib/auth-role.ts.
  admin: {
    email: env('ADMIN_EMAIL'),
  },
  supabase: {
    // These two MUST be written as literal process.env.NEXT_PUBLIC_* reads: Next.js only inlines
    // them into browser code when it can see the full name (env(name) with a variable does not work).
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim(),
    anonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
    serviceKey: env('SUPABASE_SERVICE_KEY'),
  },
  leagues: LEAGUES,
  // --- v5 engine knobs ------------------------------------------------------
  engine: {
    shrinkageK: 5, // lambda = (n*x_team + k*x_league) / (n + k)
    softFactorCapPct: 12, // max lambda shift per team per stat from soft factors
    softFactorPctPerPoint: 1.5, // one score point moves a lambda by this many percent
    // P_final = w * P_apex + (1 - w) * P_bookie. Per market group, tuned by calibration (phase 4).
    blendWeight: { default: 0.6 } as Record<string, number>,
    bestLineMinOdds: 1.25, // best line needs odds >= this where odds exist
    noOddsMaxP: 0.93, // a line with no odds above this is trivial, never "best"
    tierT1: 0.8,
    tierT2: 0.6,
    lineMoveFlagPct: 5,
    verdictTopMatches: 10, // Claude verdict only for the top N matches by best-line probability; the rest get a code verdict
    researchBudgetMinutes: 25, // wall-clock cap on the whole research stage, retries included
    researchTopMatches: 15, // Tavily + Gemini research only for the top N matches (ranked by the API-data-only model)
    researchCacheHours: 12,
    // Per-run cost guards (section 8 of the spec)
    caps: { geminiCalls: 60, claudeCalls: 15, tavilyCredits: 120, hardStopUsd: 1.5 },
  },
  // --- v6 engine (docs/APEX_V6_SPEC.md). Numbers come from backtest 2 (docs/BACKTEST_2_REPORT.md). ---
  v6: {
    tierT1: 0.8, // T1 = fair chance 80% or more
    tierT2: 0.7, // T2 = 70% to 80%
    edgeStakePct: 1, // EDGE picks only: 1% of the bankroll per bet, until 60 settled EDGE bets
    edgeMaxOdds: 1.45, // Portugal big 3 as 1X2 favourite at average odds of 1.45 or less
    pickMinOdds: 1.2, // a pick must pay at least this (average odds), so a 95% line at 1.04 is not a pick
    infoPicksMin: 5, // if fewer picks than this clear the bar, the run still shows the top ones as information
    newsTopMatches: 15, // news check (Tavily + Gemini) only for matches that carry a pick
    readTopMatches: 10, // Claude read only for the top picks
    caps: { geminiCalls: 40, claudeCalls: 12, tavilyCredits: 60, hardStopUsd: 1.0 },
  },
  // --- v7 "CONFLUENCE" engine (owner brief, 2026-12-12). Restores the v5 pipeline (research,
  // stat model, Claude verdict) and adds a market-chance gate + a 20-match shortlist + votes. ---
  v7: {
    gate: {
      minMarketChance: 0.65, // de-vigged market consensus chance, draws excluded
      minOdds: 1.25,
      maxOdds: 1.6,
    },
    shortlistSize: 20, // gated matches ranked by market chance; only the top N get research + a Claude verdict
    unitPct: 1, // 1 stake unit = 1% of the bankroll
    edgeOddsMin: 1.2, // EDGE vote: Portugal big 3 as 1X2 favourite, average odds in this range
    edgeOddsMax: 1.45,
    sixPointerBottomN: 6, // relegation six-pointer: both teams in the bottom N of the table
    congestionDays: 3, // favourite plays a cup or European game within this many days
    caps: { geminiCalls: 44, claudeCalls: 22, tavilyCredits: 90, hardStopUsd: 1.0 },
  },
  // Legacy v4 knobs: still read by /api/run and /run until phases 2-3 rewrite them.
  limits: {
    maxRunsPerDay: 2,
    maxRunsPer5Days: 2,
    maxMatchesPerRun: 12,
    perRunCostGuardUsd: 1.5,
    runMaxDurationSeconds: 300,
    staleRunGraceSeconds: 300,
  },
} as const;

export function requiredServerConfig() {
  return {
    anthropicApiKey: required('ANTHROPIC_API_KEY'),
    footballDataOrgKey: required('FOOTBALL_DATA_ORG_KEY'),
    supabaseUrl: required('NEXT_PUBLIC_SUPABASE_URL'),
    supabaseServiceKey: required('SUPABASE_SERVICE_KEY'),
  };
}
