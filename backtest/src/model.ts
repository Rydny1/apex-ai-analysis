// Stage 1 of every experiment: for each match build the full ladder of probabilities using ONLY
// matches that finished before that match's kickoff day (spec section 3.3). Two models:
//   'apex-v5'  the current engine as built: last 10 matches of this season, shrinkage k = 5,
//              league means, Poisson goals + negative binomial corners and shots on target.
//   'ratings'  attack and defence ratings from all history with time decay (spec section 4.2),
//              optional Dixon-Coles correction.
// Both end in the real engine's generateLadder() and blendLines(); nothing here reads a result or a
// price of the match being predicted, except its own PRE-MATCH odds (allowed: known before kickoff).
import type { StatRow } from '../../src/lib/engine/apex-types';
import { generateLadder, blendLines } from '../../src/lib/engine/ladder';
import { buildMatchModel, poolBaselines, type MatchModel } from '../../src/lib/engine/stat-model';
import type { StandingRow } from '../../src/lib/data/football-data-org';
import { DataStore, type Match } from './data';
import { consensusFor } from './odds';
import { dixonColesGrid, expectedCounts, fitRatings, fitRho, pickCorners, pickGoals, pickSot, type Fitted, type RatingParams } from './ratings';

const DAY_MS = 86_400_000;

export interface ProxyParams {
  restDays: number; // 0 = off. Strength of the rest-days effect on expected goals (per day of rest gap)
  form: number; // 0 = off. weight of recent form beyond the ratings
  lateSeason: number; // 0 = off. effect of "nothing to play for" late in the season
  refereeCorners: number; // 0 = off. referee corners tendency (corners only)
}

export interface ModelConfig {
  kind: 'apex-v5' | 'ratings';
  ratings: RatingParams;
  dc: 'off' | 'auto' | number; // Dixon-Coles rho
  phiScale: number; // multiplies the fitted over-dispersion of corners and shots
  statRatings: boolean; // corners and shots from the ratings fitter (else the v5 shrinkage rows)
  proxies: ProxyParams;
}

export const NO_PROXIES: ProxyParams = { restDays: 0, form: 0, lateSeason: 0, refereeCorners: 0 };

export const DEFAULT_MODEL: ModelConfig = {
  kind: 'apex-v5',
  ratings: { halfLifeDays: 180, priorWeight: 4, newTeamStrength: 0.12, iterations: 30 },
  dc: 'off',
  phiScale: 1,
  statRatings: true,
  proxies: NO_PROXIES,
};

export interface PredLine {
  market: string;
  line: number | null;
  side: string;
  label: string;
  pApex: number;
  pBookie: number | null;
  odds: number | null;
}
export interface Prediction {
  match: Match;
  lines: PredLine[];
}

const dayStart = (ms: number) => Math.floor(ms / DAY_MS) * DAY_MS;

// season start for the "this season only" v5 behaviour: 1 July before the kickoff
function seasonStartMs(kickoffMs: number): number {
  const d = new Date(kickoffMs);
  const year = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return Date.UTC(year, 6, 1);
}

function toStatRow(m: Match, team: string): StatRow {
  const isHome = m.home === team;
  const opp = isHome ? m.away : m.home;
  const values: StatRow['values'] = { goals: { for: isHome ? m.hg : m.ag, against: isHome ? m.ag : m.hg } };
  const cf = isHome ? m.hc : m.ac;
  const ca = isHome ? m.ac : m.hc;
  if (cf !== null && ca !== null) values.corners = { for: cf, against: ca };
  const sf = isHome ? m.hst : m.ast;
  const sa = isHome ? m.ast : m.hst;
  if (sf !== null && sa !== null) values.sot = { for: sf, against: sa };
  return { date: new Date(m.kickoffMs).toISOString().slice(0, 10), opponent: opp, venue: isHome ? 'H' : 'A', values, source: null };
}

function standingRows(matches: Match[], venue: 'home' | 'away' | 'total'): StandingRow[] {
  const t = new Map<string, { p: number; gf: number; ga: number }>();
  const bump = (team: string, gf: number, ga: number) => {
    const r = t.get(team) ?? { p: 0, gf: 0, ga: 0 };
    r.p += 1;
    r.gf += gf;
    r.ga += ga;
    t.set(team, r);
  };
  for (const m of matches) {
    if (venue !== 'away') bump(m.home, m.hg, m.ag);
    if (venue !== 'home') bump(m.away, m.ag, m.hg);
  }
  return [...t.entries()].map(([name, r], i) => ({ position: i + 1, points: 0, playedGames: r.p, goalsFor: r.gf, goalsAgainst: r.ga, team: { id: i + 1, name } }));
}

export class Predictor {
  private fitCache = new Map<string, Fitted>();
  private rhoCache = new Map<string, number>();
  constructor(private store: DataStore, private cfg: ModelConfig) {}

  private fit(league: Match['league'], asOf: number, stat: 'goals' | 'corners' | 'sot', history: Match[]): Fitted {
    const key = `${league}|${asOf}|${stat}`;
    let f = this.fitCache.get(key);
    if (!f) {
      f = fitRatings(history, asOf, stat === 'goals' ? pickGoals : stat === 'corners' ? pickCorners : pickSot, this.cfg.ratings);
      this.fitCache.set(key, f);
    }
    return f;
  }

  predict(m: Match): Prediction {
    const asOf = dayStart(m.kickoffMs); // earlier than kickoff, so stricter than the spec's "before kickoff"
    const history = this.store.finishedBefore(m.league, asOf);
    const model = this.cfg.kind === 'apex-v5' ? this.v5Model(m, history) : this.ratingsModel(m, history, asOf);
    const grid = this.cfg.kind === 'ratings' ? this.goalGrid(m, history, asOf, model) : undefined;
    const raw = generateLadder(model, m.home, m.away, grid ? { goalGrid: grid } : {});
    const blended = blendLines(raw, consensusFor(m));
    return {
      match: m,
      lines: blended.map((l) => ({ market: l.market, line: l.line, side: l.side, label: l.label, pApex: l.pApex, pBookie: l.pBookie, odds: l.odds })),
    };
  }

  // ---- the current v5 engine, fed the same way live feeds it (this season only, last 10) ----
  private v5Model(m: Match, history: Match[]): MatchModel {
    const start = seasonStartMs(m.kickoffMs);
    const season = history.filter((h) => h.kickoffMs >= start);
    const last10 = (team: string): StatRow[] =>
      season
        .filter((h) => h.home === team || h.away === team)
        .slice(-10)
        .map((h) => toStatRow(h, team));
    const allRows: StatRow[] = [];
    for (const h of season) {
      allRows.push(toStatRow(h, h.home), toStatRow(h, h.away));
    }
    const tables = season.length > 0 ? { home: standingRows(season, 'home'), away: standingRows(season, 'away') } : null;
    const total = standingRows(season, 'total');
    const baselines = poolBaselines(allRows, tables);
    return buildMatchModel({
      homeRows: last10(m.home),
      awayRows: last10(m.away),
      homeTableRow: total.find((r) => r.team.name === m.home),
      awayTableRow: total.find((r) => r.team.name === m.away),
      baselines,
      shifts: { home: {}, away: {} },
    });
  }

  // ---- ratings model ----
  private ratingsModel(m: Match, history: Match[], asOf: number): MatchModel {
    const p = this.cfg.ratings;
    const g = expectedCounts(this.fit(m.league, asOf, 'goals', history), m.home, m.away, p);
    const mult = proxyMultipliers(this.cfg.proxies, m, history, asOf);
    let c = { home: 5.4, away: 4.7 };
    let s = { home: 4.6, away: 3.8 };
    let phiC = 1.25;
    let phiS = 1.35;
    if (this.cfg.statRatings) {
      const fc = this.fit(m.league, asOf, 'corners', history);
      const fs = this.fit(m.league, asOf, 'sot', history);
      const ec = expectedCounts(fc, m.home, m.away, p);
      const es = expectedCounts(fs, m.home, m.away, p);
      c = { home: ec.home, away: ec.away };
      s = { home: es.home, away: es.away };
      phiC = Math.min(2.5, Math.max(1.02, fc.pearson * this.cfg.phiScale));
      phiS = Math.min(2.5, Math.max(1.02, fs.pearson * this.cfg.phiScale));
    }
    const cm = mult.corners;
    return {
      lambda: {
        goals: { home: Math.max(0.05, g.home * mult.goals.home), away: Math.max(0.05, g.away * mult.goals.away) },
        corners: { home: Math.max(0.05, c.home * cm.home), away: Math.max(0.05, c.away * cm.away) },
        sot: { home: s.home, away: s.away },
      },
      phi: { goals: 1, corners: phiC, sot: phiS },
      nUsed: { goals: { home: 0, away: 0 }, corners: { home: 0, away: 0 }, sot: { home: 0, away: 0 } },
      shifts: { home: {}, away: {} },
    };
  }

  private goalGrid(m: Match, history: Match[], asOf: number, model: MatchModel): number[][] | undefined {
    const dc = this.cfg.dc;
    if (dc === 'off') return undefined;
    let rho: number;
    if (dc === 'auto') {
      const key = `${m.league}|${asOf}`;
      let r = this.rhoCache.get(key);
      if (r === undefined) {
        r = fitRho(history, asOf, this.fit(m.league, asOf, 'goals', history), this.cfg.ratings);
        this.rhoCache.set(key, r);
      }
      rho = r;
    } else rho = dc;
    return dixonColesGrid(model.lambda.goals.home, model.lambda.goals.away, rho);
  }
}

// ---- soft factor proxies (spec section 4.5). All off by default; each is one experiment. ----
interface Mult {
  goals: { home: number; away: number };
  corners: { home: number; away: number };
}
const ONE: Mult = { goals: { home: 1, away: 1 }, corners: { home: 1, away: 1 } };

export function proxyMultipliers(px: ProxyParams, m: Match, history: Match[], asOf: number): Mult {
  if (px.restDays === 0 && px.form === 0 && px.lateSeason === 0 && px.refereeCorners === 0) return ONE;
  const out: Mult = { goals: { home: 1, away: 1 }, corners: { home: 1, away: 1 } };
  const lastGame = (team: string): Match | undefined => {
    for (let i = history.length - 1; i >= 0; i--) if (history[i].home === team || history[i].away === team) return history[i];
    return undefined;
  };
  if (px.restDays !== 0) {
    const rest = (team: string) => {
      const g = lastGame(team);
      return g ? Math.min(10, (asOf - g.kickoffMs) / DAY_MS) : 7;
    };
    const diff = Math.max(-3, Math.min(3, rest(m.home) - rest(m.away))); // days of rest advantage for home
    out.goals.home *= 1 + px.restDays * diff;
    out.goals.away *= 1 - px.restDays * diff;
  }
  if (px.form !== 0) {
    const last = (team: string, n: number) => history.filter((h) => h.home === team || h.away === team).slice(-n);
    const pts = (team: string) => {
      const g = last(team, 5);
      if (g.length < 3) return 0;
      const avg = g.reduce((s, h) => s + (h.home === team ? (h.hg > h.ag ? 3 : h.hg === h.ag ? 1 : 0) : h.ag > h.hg ? 3 : h.ag === h.hg ? 1 : 0), 0) / g.length;
      return (avg - 1.35) / 1.5; // roughly -1..+1 around an average team
    };
    out.goals.home *= 1 + px.form * pts(m.home);
    out.goals.away *= 1 + px.form * pts(m.away);
  }
  return out;
}
