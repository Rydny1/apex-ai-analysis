// Fuzzy team matching between football-data.org fixtures and the-odds-api events.
// v4 matched on exact names and silently dropped every price; this matches on
// normalised names + an alias table + kickoff time, and returns what it could not
// match so the run log can say so.
import { TEAM_ALIASES } from './team-aliases';

// Words that carry no identity. "AS Roma" -> "roma", "AFC Bournemouth" -> "bournemouth".
const NOISE_TOKENS = new Set(['fc', 'cf', 'afc', 'sc', 'cd', 'ac', 'as', 'ss', 'ssc', 'us', 'sv', 'fk', 'cfc', 'ud', 'rcd', 'ca', 'cr', 'se', 'ec', 'ud', 'club', 'de', 'del', 'la', 'the', 'calcio']);

// Lowercase, strip accents, "&" -> "and", drop punctuation, drop club-form noise.
export function normaliseTeamName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = base.split(' ').filter((t) => t.length > 0 && !NOISE_TOKENS.has(t));
  // a name made only of noise ("AC", "FC") keeps its original tokens
  return (tokens.length > 0 ? tokens : base.split(' ')).join(' ');
}

// normalised variant -> canonical (normalised) name
const ALIAS_LOOKUP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [canonical, variants] of Object.entries(TEAM_ALIASES)) {
    const canonicalNorm = normaliseTeamName(canonical);
    map.set(canonicalNorm, canonicalNorm);
    for (const variant of variants) map.set(normaliseTeamName(variant), canonicalNorm);
  }
  return map;
})();

export function canonicalTeamName(name: string): string {
  const norm = normaliseTeamName(name);
  return ALIAS_LOOKUP.get(norm) ?? norm;
}

function bigrams(text: string): string[] {
  const compact = text.replace(/\s/g, '');
  if (compact.length < 2) return [compact];
  const out: string[] = [];
  for (let i = 0; i < compact.length - 1; i++) out.push(compact.slice(i, i + 2));
  return out;
}

// Sorensen-Dice on character bigrams, 0..1.
function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const left = bigrams(a);
  const right = bigrams(b);
  if (left.length === 0 || right.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const g of left) counts.set(g, (counts.get(g) ?? 0) + 1);
  let overlap = 0;
  for (const g of right) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      overlap += 1;
      counts.set(g, c - 1);
    }
  }
  return (2 * overlap) / (left.length + right.length);
}

// 0..1. Same canonical team = 1. A name whose every word appears in the other
// ("braga" in "sporting braga") scores 0.9. Otherwise bigram similarity.
export function teamSimilarity(a: string, b: string): number {
  const ca = canonicalTeamName(a);
  const cb = canonicalTeamName(b);
  if (ca === cb) return 1;
  const ta = ca.split(' ');
  const tb = cb.split(' ');
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (short.length >= 1 && short.some((t) => t.length >= 4) && short.every((t) => long.includes(t)) && short.length < long.length) {
    return 0.9;
  }
  return diceSimilarity(ca, cb);
}

export interface MatchableFixture {
  home: string;
  away: string;
  kickoff: string; // ISO
}

export interface MatchableEvent {
  id: string;
  home: string;
  away: string;
  commence: string; // ISO
}

export const TEAM_MATCH_MIN_SIMILARITY = 0.85;
export const TEAM_MATCH_MAX_KICKOFF_GAP_MS = 3 * 60 * 60 * 1000;

// Best event for a fixture: both teams >= 0.85 similar and kickoff within 3h.
// Returns null when nothing qualifies (the caller logs it and the match is
// scored without odds, never dropped).
export function matchFixtureToEvent<E extends MatchableEvent>(fixture: MatchableFixture, events: E[]): { event: E; score: number } | null {
  const kickoff = new Date(fixture.kickoff).getTime();
  let best: { event: E; score: number } | null = null;

  for (const event of events) {
    const gap = Math.abs(new Date(event.commence).getTime() - kickoff);
    if (!Number.isFinite(gap) || gap > TEAM_MATCH_MAX_KICKOFF_GAP_MS) continue;
    const homeScore = teamSimilarity(fixture.home, event.home);
    const awayScore = teamSimilarity(fixture.away, event.away);
    if (homeScore < TEAM_MATCH_MIN_SIMILARITY || awayScore < TEAM_MATCH_MIN_SIMILARITY) continue;
    const score = (homeScore + awayScore) / 2;
    if (!best || score > best.score) best = { event, score };
  }
  return best;
}
