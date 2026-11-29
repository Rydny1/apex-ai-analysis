// Shared shapes for the v5 engine (S1-S7). Everything numeric is plain data so it
// can be unit-tested and written to Supabase as-is.

export type StatKey = 'goals' | 'corners' | 'sot' | 'cards' | 'fouls';
export const STAT_KEYS: StatKey[] = ['goals', 'corners', 'sot', 'cards', 'fouls'];

export type Venue = 'H' | 'A';

// One past match of one team, already cleaned. "for" = this team's own count,
// "against" = what the opponent got in that match. For cards, "for" is cards this
// team received, "against" is cards the opponent received.
export interface StatRow {
  date: string; // YYYY-MM-DD
  opponent: string;
  venue: Venue | null;
  values: Partial<Record<StatKey, { for: number; against: number }>>;
  source: string | null;
}

export interface Injury {
  team: 'home' | 'away';
  player: string;
  role: string | null;
  importance: 1 | 2 | 3;
  status: string | null;
}

export interface ResearchResult {
  homeRows: StatRow[];
  awayRows: StatRow[];
  injuries: Injury[];
  lineupNews: string | null;
  manager: string | null;
  morale: string | null;
  motivation: string | null;
  congestion: string | null;
  travel: string | null;
  derby: boolean;
  weather: string | null;
  publicBetting: string | null;
  sources: string[];
  droppedRows: number; // rows the cleaner removed (wrong season, impossible values, duplicates)
  soft?: SoftFactors | null; // soft-factor scores Gemini gave in the same call (null = unusable)
  tavilyCredits?: number;
  model?: string | null; // which Gemini model did this match's research
}

export interface FixtureInfo {
  fixtureId: string; // football-data.org match id
  leagueCode: string;
  leagueName: string;
  home: { id: number; name: string };
  away: { id: number; name: string };
  kickoff: string; // ISO UTC
}

// A bet we can price: one market, one line, one side.
export interface LadderLine {
  market: string;
  line: number | null;
  side: string;
  label: string; // human text: "Over 2.5 goals", "Arsenal -1"
  pApex: number; // 0..1, from the stat models
  pBookie: number | null; // de-vigged consensus, where the book prices this line
  pFinal: number; // blended
  odds: number | null; // best price across books
  book: string | null;
  breakEven: number | null; // 1 / odds
  tier: 'T1' | 'T2' | 'TRACKED';
  labels: string[]; // "check odds", "line moved", ...
}

export interface Verdict {
  verdict: 'BET' | 'SKIP';
  stake: number; // units, 0 when SKIP
  reasons: string[];
  caseAgainst: string;
  confidence: number; // 0..100
  skipReason: string | null;
  lineIndex: number; // which of the top lines it backs (0 = best)
  source: 'claude' | 'code'; // 'code' = fallback when the AI call failed
}

export interface SoftFactorScore {
  factor: string;
  score: number; // -3..+3
  evidence: string;
  stats: StatKey[];
}

export interface SoftFactors {
  home: SoftFactorScore[];
  away: SoftFactorScore[];
  volatility: { score: number; evidence: string }; // 0..3
}
