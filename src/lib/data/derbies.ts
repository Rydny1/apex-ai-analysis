// Known derby / rivalry pairs per league, for the "derby" trap tag (docs: APEX v7 CONFLUENCE
// brief). Not exhaustive - a missed derby only means one fewer trap tag, it never blocks a run.
import { canonicalTeamName } from './team-match';

const DERBY_PAIRS_RAW: Record<string, [string, string][]> = {
  PL: [
    ['Manchester United', 'Manchester City'],
    ['Liverpool', 'Everton'],
    ['Arsenal', 'Tottenham Hotspur'],
    ['Arsenal', 'Chelsea'],
    ['Chelsea', 'Tottenham Hotspur'],
    ['West Ham United', 'Tottenham Hotspur'],
  ],
  ELC: [
    ['Sheffield United', 'Sheffield Wednesday'],
    ['Norwich City', 'Ipswich Town'],
    ['Leeds United', 'Sheffield Wednesday'],
    ['Preston North End', 'Blackburn Rovers'],
    ['Bristol City', 'Cardiff City'],
    ['West Bromwich Albion', 'Birmingham City'],
  ],
  PD: [
    ['Real Madrid', 'Barcelona'],
    ['Real Madrid', 'Atletico Madrid'],
    ['Barcelona', 'Espanyol'],
    ['Sevilla', 'Real Betis'],
    ['Real Sociedad', 'Athletic Bilbao'],
    ['Valencia', 'Villarreal'],
  ],
  SA: [
    ['Inter Milan', 'AC Milan'],
    ['AS Roma', 'Lazio'],
    ['Juventus', 'Torino'],
    ['Fiorentina', 'Juventus'],
    ['Genoa', 'Sampdoria'],
  ],
  BL1: [
    ['Borussia Dortmund', 'Schalke 04'],
    ['Bayern Munich', 'Borussia Dortmund'],
    ['Hamburger SV', 'St Pauli'],
    ['FC Koln', 'Borussia Monchengladbach'],
  ],
  FL1: [
    ['Paris Saint Germain', 'Marseille'],
    ['Lyon', 'Saint-Etienne'],
    ['Nice', 'Monaco'],
  ],
  DED: [
    ['Ajax', 'Feyenoord'],
    ['Ajax', 'PSV Eindhoven'],
    ['PSV Eindhoven', 'Feyenoord'],
  ],
  PPL: [
    ['Benfica', 'FC Porto'],
    ['Benfica', 'Sporting CP'],
    ['Sporting CP', 'FC Porto'],
    ['FC Porto', 'Boavista'],
  ],
};

const DERBY_PAIRS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(DERBY_PAIRS_RAW).map(([league, pairs]) => [
    league,
    new Set(pairs.map(([a, b]) => [canonicalTeamName(a), canonicalTeamName(b)].sort().join('|'))),
  ]),
);

export function isDerby(leagueCode: string, home: string, away: string): boolean {
  const pairs = DERBY_PAIRS[leagueCode];
  if (!pairs) return false;
  const key = [canonicalTeamName(home), canonicalTeamName(away)].sort().join('|');
  return pairs.has(key);
}
