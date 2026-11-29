// Small samples lie: a team that scored 3 in each of its last 2 matches is not a
// 3-goals-per-game team. Shrinkage pulls a team's average toward the league
// average, hard when n is small and barely at all when n is large:
//
//   lambda = (n * team_mean + k * league_mean) / (n + k),   k = 5
//
// With n = 0 the answer is the league mean; with n = 10, k = 5 the team gets 2/3 of
// the weight.
export function shrunkRate(n: number, teamMean: number, leagueMean: number, k = 5): number {
  if (!Number.isFinite(teamMean) || n <= 0) return leagueMean;
  return (n * teamMean + k * leagueMean) / (n + k);
}

export function mean(values: number[]): number {
  if (values.length === 0) return NaN;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

export function variance(values: number[]): number {
  if (values.length < 2) return NaN;
  const m = mean(values);
  return values.reduce((s, v) => s + (v - m) ** 2, 0) / (values.length - 1);
}

// Expected value of one stat for one team in this match:
//   league_home_mean (or away) x (team attack / league attack) x (opp concede / league concede)
// attack and concede are already shrunk. `leagueFor`/`leagueAgainst` are the
// venue-neutral league means a team produces / gives up per match.
export function matchExpectation(params: {
  venueLeagueMean: number; // league mean for a team at this venue (home or away)
  teamAttack: number; // shrunk, per match
  opponentConcede: number; // shrunk, per match
  leagueNeutralMean: number; // venue-neutral league mean per team per match
}): number {
  const { venueLeagueMean, teamAttack, opponentConcede, leagueNeutralMean } = params;
  if (leagueNeutralMean <= 0) return venueLeagueMean;
  return venueLeagueMean * (teamAttack / leagueNeutralMean) * (opponentConcede / leagueNeutralMean);
}
