// Team ratings model (spec section 4.2). Each team gets an attack and a defence rating from all the
// matches played BEFORE the prediction date, with older matches counting less (half-life decay).
//
//   home goals ~ mu * h * attack(home) * defence(away)
//   away goals ~ mu * attack(away) * defence(home)
//
// h is the home advantage of the league. Ratings are fitted by the standard alternating
// update for a Poisson model (no optimiser, deterministic). A team with little history is
// pulled toward a prior rating (priorWeight pseudo-matches); a team with NO history in this
// league starts at the "promoted team" prior (newTeamAttack / newTeamDefence).
// The same fitter is used for goals, corners and shots on target (they only differ in the count).
import type { Match } from './data';

const DAY_MS = 86_400_000;

export interface RatingParams {
  halfLifeDays: number;
  priorWeight: number; // pseudo-matches pulling a rating toward its prior
  newTeamStrength: number; // promoted-team prior for a team with no history here: attack 1 - s, defence 1 + s
  iterations: number;
}

export interface Fitted {
  mu: number;
  h: number;
  att: Map<string, number>;
  def: Map<string, number>;
  nEff: Map<string, number>; // decayed number of matches behind each team
  matches: number;
  totalWeight: number;
  pearson: number; // weighted mean of (x - lambda)^2 / lambda, the over-dispersion estimate
}

export type CountPicker = (m: Match) => [number, number] | null;

export const pickGoals: CountPicker = (m) => [m.hg, m.ag];
export const pickCorners: CountPicker = (m) => (m.hc === null || m.ac === null ? null : [m.hc, m.ac]);
export const pickSot: CountPicker = (m) => (m.hst === null || m.ast === null ? null : [m.hst, m.ast]);

interface Row {
  home: string;
  away: string;
  hv: number;
  av: number;
  w: number;
}

export function fitRatings(history: Match[], asOfMs: number, pick: CountPicker, p: RatingParams): Fitted {
  const rows: Row[] = [];
  for (const m of history) {
    const v = pick(m);
    if (!v) continue;
    const age = (asOfMs - m.kickoffMs) / DAY_MS;
    if (age < 0) continue; // belt and braces: never use a match from the future
    rows.push({ home: m.home, away: m.away, hv: v[0], av: v[1], w: Math.pow(0.5, age / p.halfLifeDays) });
  }
  const teams = new Set<string>();
  for (const r of rows) {
    teams.add(r.home);
    teams.add(r.away);
  }
  const att = new Map<string, number>();
  const def = new Map<string, number>();
  const nEff = new Map<string, number>();
  for (const t of teams) {
    att.set(t, 1);
    def.set(t, 1);
    nEff.set(t, 0);
  }
  let totalWeight = 0;
  let homeSum = 0;
  let awaySum = 0;
  for (const r of rows) {
    totalWeight += r.w;
    homeSum += r.w * r.hv;
    awaySum += r.w * r.av;
    nEff.set(r.home, (nEff.get(r.home) ?? 0) + r.w);
    nEff.set(r.away, (nEff.get(r.away) ?? 0) + r.w);
  }
  if (rows.length === 0 || totalWeight === 0 || homeSum + awaySum === 0) {
    return { mu: 1, h: 1, att, def, nEff, matches: 0, totalWeight: 0, pearson: 1 };
  }
  let mu = awaySum / totalWeight || 0.01;
  let h = homeSum / Math.max(1e-9, awaySum);

  for (let it = 0; it < p.iterations; it++) {
    // mu and h
    let numA = 0;
    let denA = 0;
    for (const r of rows) {
      numA += r.w * r.av;
      denA += r.w * (att.get(r.away) as number) * (def.get(r.home) as number);
    }
    mu = numA / Math.max(1e-9, denA);
    let numH = 0;
    let denH = 0;
    for (const r of rows) {
      numH += r.w * r.hv;
      denH += r.w * mu * (att.get(r.home) as number) * (def.get(r.away) as number);
    }
    h = numH / Math.max(1e-9, denH);

    // attack
    const aNum = new Map<string, number>();
    const aDen = new Map<string, number>();
    const dNum = new Map<string, number>();
    const dDen = new Map<string, number>();
    for (const r of rows) {
      const dAway = def.get(r.away) as number;
      const dHome = def.get(r.home) as number;
      const aHome = att.get(r.home) as number;
      const aAway = att.get(r.away) as number;
      aNum.set(r.home, (aNum.get(r.home) ?? 0) + r.w * r.hv);
      aDen.set(r.home, (aDen.get(r.home) ?? 0) + r.w * mu * h * dAway);
      aNum.set(r.away, (aNum.get(r.away) ?? 0) + r.w * r.av);
      aDen.set(r.away, (aDen.get(r.away) ?? 0) + r.w * mu * dHome);
      // defence: goals conceded
      dNum.set(r.away, (dNum.get(r.away) ?? 0) + r.w * r.hv);
      dDen.set(r.away, (dDen.get(r.away) ?? 0) + r.w * mu * h * aHome);
      dNum.set(r.home, (dNum.get(r.home) ?? 0) + r.w * r.av);
      dDen.set(r.home, (dDen.get(r.home) ?? 0) + r.w * mu * aAway);
    }
    const pseudo = p.priorWeight * mu;
    for (const t of teams) {
      att.set(t, ((aNum.get(t) ?? 0) + pseudo * 1) / ((aDen.get(t) ?? 0) + pseudo));
      def.set(t, ((dNum.get(t) ?? 0) + pseudo * 1) / ((dDen.get(t) ?? 0) + pseudo));
    }
    // keep the scale identifiable: average attack = average defence = 1
    let sa = 0;
    let sd = 0;
    for (const t of teams) {
      sa += att.get(t) as number;
      sd += def.get(t) as number;
    }
    sa /= teams.size;
    sd /= teams.size;
    for (const t of teams) {
      att.set(t, (att.get(t) as number) / sa);
      def.set(t, (def.get(t) as number) / sd);
    }
    mu *= sa * sd;
  }

  let pearson = 0;
  for (const r of rows) {
    const lh = mu * h * (att.get(r.home) as number) * (def.get(r.away) as number);
    const la = mu * (att.get(r.away) as number) * (def.get(r.home) as number);
    pearson += r.w * (((r.hv - lh) ** 2) / Math.max(0.05, lh) + ((r.av - la) ** 2) / Math.max(0.05, la)) / 2;
  }
  pearson /= totalWeight;
  return { mu, h, att, def, nEff, matches: rows.length, totalWeight, pearson };
}

// Expected counts for one match. A team with no history in this league gets the promoted-team prior.
export function expectedCounts(f: Fitted, home: string, away: string, p: RatingParams): { home: number; away: number; homeKnown: boolean; awayKnown: boolean } {
  const aH = f.att.get(home);
  const dH = f.def.get(home);
  const aA = f.att.get(away);
  const dA = f.def.get(away);
  const ah = aH ?? 1 - p.newTeamStrength;
  const dh = dH ?? 1 + p.newTeamStrength;
  const aa = aA ?? 1 - p.newTeamStrength;
  const da = dA ?? 1 + p.newTeamStrength;
  return { home: Math.max(0.05, f.mu * f.h * ah * da), away: Math.max(0.05, f.mu * aa * dh), homeKnown: aH !== undefined, awayKnown: aA !== undefined };
}

// ---- Dixon-Coles low-score correction --------------------------------------------------

function tau(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

function poissonRow(lambda: number, maxK: number): number[] {
  const out = new Array<number>(maxK + 1).fill(0);
  out[0] = Math.exp(-lambda);
  for (let k = 0; k < maxK; k++) out[k + 1] = (out[k] * lambda) / (k + 1);
  return out;
}

/** 11x11 score grid with the Dixon-Coles correction. rho = 0 gives plain independent Poisson. */
export function dixonColesGrid(lh: number, la: number, rho: number, maxGoals = 10): number[][] {
  const home = poissonRow(lh, maxGoals);
  const away = poissonRow(la, maxGoals);
  const grid = home.map((ph, x) => away.map((pa, y) => Math.max(0, ph * pa * tau(x, y, lh, la, rho))));
  return grid;
}

/** Weighted log-likelihood of the low-score cells for a given rho: picks rho from past data only. */
export function fitRho(history: Match[], asOfMs: number, f: Fitted, p: RatingParams): number {
  const rows: { x: number; y: number; lh: number; la: number; w: number }[] = [];
  for (const m of history) {
    const age = (asOfMs - m.kickoffMs) / DAY_MS;
    if (age < 0 || m.hg > 1 || m.ag > 1) continue;
    const e = expectedCounts(f, m.home, m.away, p);
    rows.push({ x: m.hg, y: m.ag, lh: e.home, la: e.away, w: Math.pow(0.5, age / p.halfLifeDays) });
  }
  if (rows.length < 50) return 0;
  let best = 0;
  let bestLl = -Infinity;
  for (let k = 0; k <= 25; k++) {
    const rho = -0.2 + k * 0.01; // -0.20 .. +0.05
    let ll = 0;
    let ok = true;
    for (const r of rows) {
      const t = tau(r.x, r.y, r.lh, r.la, rho);
      if (t <= 0) {
        ok = false;
        break;
      }
      ll += r.w * Math.log(t);
    }
    if (ok && ll > bestLl) {
      bestLl = ll;
      best = rho;
    }
  }
  return best;
}
