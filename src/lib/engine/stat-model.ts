// S4 Stat models. Pure code, no AI, no network. For each team and each stat
// (goals, corners, shots on target, cards, fouls):
//   1. league baseline per stat per venue
//   2. shrink each team's own average toward the league (k = 5)
//   3. expectation = venue league mean x team attack x opponent concede
//   4. multiply by the capped soft-factor shift from Claude call A
// Goals become a Poisson score grid downstream, the rest negative binomials.
import { config } from '../config';
import type { SoftFactors, StatKey, StatRow } from './apex-types';
import { STAT_KEYS } from './apex-types';
import { matchExpectation, mean, shrunkRate, variance } from './pipeline/shrinkage';
import type { StandingRow } from '../data/football-data-org';

export interface LeagueBaseline {
  homeMean: number; // what a home team produces per match
  awayMean: number;
  phi: number; // variance ratio for the negative binomial (1 = Poisson)
  n: number; // sample size behind the venue means (0 = pure prior)
  source: 'table' | 'pooled' | 'prior';
}
export type LeagueBaselines = Record<StatKey, LeagueBaseline>;

// Documented priors: typical top-flight European values per team per match. Used
// only until real data outweighs them (they carry the weight of PRIOR_WEIGHT rows).
export const PRIORS: Record<StatKey, { home: number; away: number; phi: number }> = {
  goals: { home: 1.5, away: 1.2, phi: 1 },
  corners: { home: 5.4, away: 4.7, phi: 1.25 },
  sot: { home: 4.6, away: 3.8, phi: 1.35 },
  cards: { home: 1.9, away: 2.1, phi: 1.3 },
  fouls: { home: 11.8, away: 12.0, phi: 1.2 },
};
const PRIOR_WEIGHT = 20;
const MIN_POOL_FOR_PHI = 40;

function blend(n: number, pooled: number, prior: number): number {
  return (n * pooled + PRIOR_WEIGHT * prior) / (n + PRIOR_WEIGHT);
}

// Goals baseline from the real home/away tables: total home goals / total home games.
export function goalsBaselineFromTables(home: StandingRow[], away: StandingRow[]): LeagueBaseline | null {
  const homeGames = home.reduce((s, r) => s + r.playedGames, 0);
  const awayGames = away.reduce((s, r) => s + r.playedGames, 0);
  if (homeGames < 10 || awayGames < 10) return null;
  return {
    homeMean: home.reduce((s, r) => s + r.goalsFor, 0) / homeGames,
    awayMean: away.reduce((s, r) => s + r.goalsFor, 0) / awayGames,
    phi: 1,
    n: Math.min(homeGames, awayGames),
    source: 'table',
  };
}

// League baselines for the stats the free tables do not carry, from every team row
// researched in this league during the run. Needs real volume before it is trusted
// (blended with the prior either way); the dispersion needs 40+ rows.
export function poolBaselines(rows: StatRow[], tables: { home: StandingRow[]; away: StandingRow[] } | null): LeagueBaselines {
  const out = {} as LeagueBaselines;
  for (const stat of STAT_KEYS) {
    const prior = PRIORS[stat];
    if (stat === 'goals') {
      const fromTable = tables ? goalsBaselineFromTables(tables.home, tables.away) : null;
      out.goals = fromTable ?? { homeMean: prior.home, awayMean: prior.away, phi: 1, n: 0, source: 'prior' };
      continue;
    }
    const homeVals: number[] = [];
    const awayVals: number[] = [];
    const all: number[] = [];
    for (const row of rows) {
      const v = row.values[stat];
      if (!v) continue;
      all.push(v.for);
      if (row.venue === 'H') homeVals.push(v.for);
      else if (row.venue === 'A') awayVals.push(v.for);
    }
    const homeMean = homeVals.length > 0 ? blend(homeVals.length, mean(homeVals), prior.home) : prior.home;
    const awayMean = awayVals.length > 0 ? blend(awayVals.length, mean(awayVals), prior.away) : prior.away;
    const m = mean(all);
    const v = variance(all);
    const phi = all.length >= MIN_POOL_FOR_PHI && m > 0 && Number.isFinite(v) ? Math.min(2, Math.max(1.02, v / m)) : prior.phi;
    out[stat] = {
      homeMean,
      awayMean,
      phi,
      n: Math.min(homeVals.length, awayVals.length),
      source: homeVals.length + awayVals.length > 0 ? 'pooled' : 'prior',
    };
  }
  return out;
}

export interface TeamSample {
  n: number;
  forMean: number;
  againstMean: number;
  source: 'research' | 'table' | 'none';
}

export function teamSampleFromRows(rows: StatRow[], stat: StatKey): TeamSample {
  const forVals: number[] = [];
  const againstVals: number[] = [];
  for (const row of rows) {
    const v = row.values[stat];
    if (!v) continue;
    forVals.push(v.for);
    againstVals.push(v.against);
  }
  if (forVals.length === 0) return { n: 0, forMean: NaN, againstMean: NaN, source: 'none' };
  return { n: forVals.length, forMean: mean(forVals), againstMean: mean(againstVals), source: 'research' };
}

export function goalsSampleFromTable(row: StandingRow | undefined): TeamSample {
  if (!row || row.playedGames < 1) return { n: 0, forMean: NaN, againstMean: NaN, source: 'none' };
  return { n: Math.min(row.playedGames, 10), forMean: row.goalsFor / row.playedGames, againstMean: row.goalsAgainst / row.playedGames, source: 'table' };
}

// --- soft factors: Claude's scores -> capped lambda shifts ---------------------------

export type ShiftMap = { home: Partial<Record<StatKey, number>>; away: Partial<Record<StatKey, number>> };

// Each score point moves a lambda by softFactorPctPerPoint percent; all factors
// for a team/stat add up and the total is capped at +/-softFactorCapPct. The model
// can never swing a number by more than 12%, however confident its prose sounds.
export function shiftsFromSoftFactors(sf: SoftFactors | null): ShiftMap {
  const out: ShiftMap = { home: {}, away: {} };
  if (!sf) return out;
  const cap = config.engine.softFactorCapPct / 100;
  const perPoint = config.engine.softFactorPctPerPoint / 100;
  for (const side of ['home', 'away'] as const) {
    for (const item of sf[side]) {
      const clamped = Math.max(-3, Math.min(3, item.score));
      for (const stat of item.stats) out[side][stat] = (out[side][stat] ?? 0) + clamped * perPoint;
    }
    for (const stat of STAT_KEYS) {
      const v = out[side][stat];
      if (v !== undefined) out[side][stat] = Math.max(-cap, Math.min(cap, v));
    }
  }
  return out;
}

// --- the match model ---------------------------------------------------------------------

export interface MatchModel {
  lambda: Record<StatKey, { home: number; away: number }>;
  phi: Record<StatKey, number>;
  nUsed: Record<StatKey, { home: number; away: number }>;
  shifts: ShiftMap;
}

export function buildMatchModel(params: {
  homeRows: StatRow[];
  awayRows: StatRow[];
  homeTableRow?: StandingRow;
  awayTableRow?: StandingRow;
  baselines: LeagueBaselines;
  shifts: ShiftMap;
}): MatchModel {
  const { homeRows, awayRows, homeTableRow, awayTableRow, baselines, shifts } = params;
  const k = config.engine.shrinkageK;
  const lambda = {} as MatchModel['lambda'];
  const phi = {} as MatchModel['phi'];
  const nUsed = {} as MatchModel['nUsed'];

  for (const stat of STAT_KEYS) {
    const base = baselines[stat];
    const neutral = (base.homeMean + base.awayMean) / 2;

    let homeSample = teamSampleFromRows(homeRows, stat);
    let awaySample = teamSampleFromRows(awayRows, stat);
    if (stat === 'goals') {
      // the real table covers the whole season; research covers the last 10.
      // Use whichever has more matches behind it.
      const homeTable = goalsSampleFromTable(homeTableRow);
      const awayTable = goalsSampleFromTable(awayTableRow);
      if (homeTable.n > homeSample.n) homeSample = homeTable;
      if (awayTable.n > awaySample.n) awaySample = awayTable;
    }

    const homeAttack = shrunkRate(homeSample.n, homeSample.forMean, neutral, k);
    const homeConcede = shrunkRate(homeSample.n, homeSample.againstMean, neutral, k);
    const awayAttack = shrunkRate(awaySample.n, awaySample.forMean, neutral, k);
    const awayConcede = shrunkRate(awaySample.n, awaySample.againstMean, neutral, k);

    const homeBase = matchExpectation({ venueLeagueMean: base.homeMean, teamAttack: homeAttack, opponentConcede: awayConcede, leagueNeutralMean: neutral });
    const awayBase = matchExpectation({ venueLeagueMean: base.awayMean, teamAttack: awayAttack, opponentConcede: homeConcede, leagueNeutralMean: neutral });

    const homeShift = shifts.home[stat] ?? 0;
    const awayShift = shifts.away[stat] ?? 0;
    // floor keeps a degenerate input from producing a zero or negative lambda
    lambda[stat] = { home: Math.max(0.05, homeBase * (1 + homeShift)), away: Math.max(0.05, awayBase * (1 + awayShift)) };
    phi[stat] = base.phi;
    nUsed[stat] = { home: homeSample.n, away: awaySample.n };
  }
  return { lambda, phi, nUsed, shifts };
}
