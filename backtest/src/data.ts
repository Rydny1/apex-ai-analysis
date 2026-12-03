// Data layer. Reads the saved Football-Data CSV files and answers one question safely:
// "which matches had finished before this kickoff?" (the no-peeking rule, spec section 3.3).
//
// LOCKED SEASONS (spec section 3.4): 2025/26 and 2026/27 can only be loaded through
// loadLockedSeasons(), which only backtest/final.ts calls. loadTuningData() never reads them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseCsv } from './csv';

export const LEAGUES = ['E0', 'E1', 'D1', 'I1', 'SP1', 'F1', 'N1', 'P1'] as const;
export type LeagueId = (typeof LEAGUES)[number];
export const LEAGUE_NAMES: Record<LeagueId, string> = { E0: 'Premier League', E1: 'Championship', D1: 'Bundesliga', I1: 'Serie A', SP1: 'La Liga', F1: 'Ligue 1', N1: 'Eredivisie', P1: 'Primeira Liga' };

export const WARMUP_SEASON = '2223';
export const TUNING_SEASONS = ['2324', '2425'] as const;
export const LOCKED_SEASONS = ['2526', '2627'] as const;
const RAW_DIR = path.join(__dirname, '..', 'data', 'raw');

// Bookmaker prices for one match. `pre` = quoted before the match (usable as an input for that
// match). `close` = closing prices, benchmark only: no predictor may read them.
export interface Prices {
  b365: { h: number | null; d: number | null; a: number | null; o25: number | null; u25: number | null; ahLine: number | null; ahH: number | null; ahA: number | null };
  avg: { h: number | null; d: number | null; a: number | null; o25: number | null; u25: number | null; ahH: number | null; ahA: number | null };
  max: { h: number | null; d: number | null; a: number | null; o25: number | null; u25: number | null; ahH: number | null; ahA: number | null };
}
export interface ClosingPrices {
  ps: { h: number | null; d: number | null; a: number | null; o25: number | null; u25: number | null; ahLine: number | null; ahH: number | null; ahA: number | null };
  avg: { h: number | null; d: number | null; a: number | null };
}

export interface Match {
  id: string; // season_league_row
  season: string;
  league: LeagueId;
  home: string;
  away: string;
  kickoffMs: number; // file times are UK local; used consistently across the whole dataset
  hasTime: boolean;
  /** the moment the result is safe to use as history */
  availableAtMs: number;
  hg: number;
  ag: number;
  hthg: number | null;
  htag: number | null;
  hs: number | null;
  as: number | null;
  hst: number | null;
  ast: number | null;
  hc: number | null;
  ac: number | null;
  referee: string | null;
  pre: Prices;
  close: ClosingPrices;
}

const num = (v: string | undefined): number | null => {
  if (v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const odd = (v: string | undefined): number | null => {
  const n = num(v);
  return n !== null && n > 1 ? n : null;
};

function parseKickoff(date: string, time: string): { ms: number; hasTime: boolean } | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(date);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const t = /^(\d{1,2}):(\d{2})$/.exec(time);
  const hours = t ? Number(t[1]) : 0;
  const mins = t ? Number(t[2]) : 0;
  return { ms: Date.UTC(year, Number(m[2]) - 1, Number(m[1]), hours, mins), hasTime: Boolean(t) };
}

// A match is history only 3 hours after kickoff (a match lasts about 2h); with no kickoff time
// in the file it is history from the next calendar day. Both are strictly conservative.
export const HISTORY_DELAY_MS = 3 * 3600_000;
const DAY_MS = 24 * 3600_000;

export function rowToMatch(r: Record<string, string>, season: string, league: LeagueId, idx: number): Match | null {
  const k = parseKickoff(r.Date, r.Time);
  const hg = num(r.FTHG);
  const ag = num(r.FTAG);
  if (!k || hg === null || ag === null || !r.HomeTeam || !r.AwayTeam) return null;
  return {
    id: `${season}_${league}_${idx}`,
    season,
    league,
    home: r.HomeTeam,
    away: r.AwayTeam,
    kickoffMs: k.ms,
    hasTime: k.hasTime,
    availableAtMs: k.hasTime ? k.ms + HISTORY_DELAY_MS : k.ms + DAY_MS,
    hg,
    ag,
    hthg: num(r.HTHG),
    htag: num(r.HTAG),
    hs: num(r.HS),
    as: num(r.AS),
    hst: num(r.HST),
    ast: num(r.AST),
    hc: num(r.HC),
    ac: num(r.AC),
    referee: r.Referee ? r.Referee : null,
    pre: {
      b365: { h: odd(r.B365H), d: odd(r.B365D), a: odd(r.B365A), o25: odd(r['B365>2.5']), u25: odd(r['B365<2.5']), ahLine: num(r.AHh), ahH: odd(r.B365AHH), ahA: odd(r.B365AHA) },
      avg: { h: odd(r.AvgH), d: odd(r.AvgD), a: odd(r.AvgA), o25: odd(r['Avg>2.5']), u25: odd(r['Avg<2.5']), ahH: odd(r.AvgAHH), ahA: odd(r.AvgAHA) },
      max: { h: odd(r.MaxH), d: odd(r.MaxD), a: odd(r.MaxA), o25: odd(r['Max>2.5']), u25: odd(r['Max<2.5']), ahH: odd(r.MaxAHH), ahA: odd(r.MaxAHA) },
    },
    close: {
      ps: { h: odd(r.PSCH) ?? odd(r.PCH), d: odd(r.PSCD) ?? odd(r.PCD), a: odd(r.PSCA) ?? odd(r.PCA), o25: odd(r['PC>2.5']), u25: odd(r['PC<2.5']), ahLine: num(r.AHCh), ahH: odd(r.PCAHH), ahA: odd(r.PCAHA) },
      avg: { h: odd(r.AvgCH), d: odd(r.AvgCD), a: odd(r.AvgCA) },
    },
  };
}

function loadSeason(season: string): Match[] {
  const out: Match[] = [];
  for (const league of LEAGUES) {
    const text = readFileSync(path.join(RAW_DIR, `${season}_${league}.csv`), 'utf8');
    parseCsv(text).forEach((row, i) => {
      const m = rowToMatch(row, season, league, i);
      if (m) out.push(m);
    });
  }
  return out;
}

export class DataStore {
  private byLeague = new Map<LeagueId, Match[]>();
  constructor(matches: Match[]) {
    for (const m of [...matches].sort((a, b) => a.kickoffMs - b.kickoffMs || a.id.localeCompare(b.id))) {
      const list = this.byLeague.get(m.league) ?? [];
      list.push(m);
      this.byLeague.set(m.league, list);
    }
  }
  all(league: LeagueId): Match[] {
    return this.byLeague.get(league) ?? [];
  }
  /** THE no-peeking gate: only matches whose result was safe to use before `asOfMs`. */
  finishedBefore(league: LeagueId, asOfMs: number): Match[] {
    const list = this.byLeague.get(league) ?? [];
    const out: Match[] = [];
    for (const m of list) {
      if (m.kickoffMs >= asOfMs) break; // sorted by kickoff: nothing later can be history
      if (m.availableAtMs <= asOfMs) out.push(m);
    }
    return out;
  }
}

/** Warm-up + tuning seasons only. Never touches the locked files. */
export function loadTuningData(): { store: DataStore; warmup: Match[]; tuning: Match[] } {
  const warmup = loadSeason(WARMUP_SEASON);
  const tuning = TUNING_SEASONS.flatMap((s) => loadSeason(s));
  return { store: new DataStore([...warmup, ...tuning]), warmup, tuning };
}

/** Locked seasons. Only backtest/final.ts may call this (guarded by FINAL_LOCK there). */
export function loadLockedSeasons(): Match[] {
  return LOCKED_SEASONS.flatMap((s) => loadSeason(s));
}

export function seasonLabel(code: string): string {
  return `20${code.slice(0, 2)}/${code.slice(2)}`;
}
