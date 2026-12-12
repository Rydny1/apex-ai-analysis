// Trap tags for the v7 vote (docs: APEX v7 CONFLUENCE brief, item 4). Found by code only,
// from fixtures and tables already fetched in S1/S2 - no extra API cost. A trap tag never
// blocks a pick; it only costs the match one vote.
import type { FixtureInfo } from './apex-types';
import type { StandingRow } from '../data/football-data-org';
import { canonicalTeamName } from '../data/team-match';
import { isDerby } from '../data/derbies';
import { isPromoted } from '../data/promoted';

export const TRAP = {
  derby: 'derby',
  sixPointer: 'relegation six-pointer',
  promotedFavourite: 'promoted favourite',
  congestion: 'fixture congestion',
} as const;

export function isSixPointer(homeRow: StandingRow | undefined, awayRow: StandingRow | undefined, totalTeams: number, bottomN: number): boolean {
  if (!homeRow || !awayRow || totalTeams <= 0) return false;
  const cutoff = totalTeams - bottomN + 1; // position >= cutoff is "bottom N"
  return homeRow.position >= cutoff && awayRow.position >= cutoff;
}

export function isPromotedFavourite(leagueCode: string, favouriteTeam: string | null): boolean {
  return favouriteTeam !== null && isPromoted(leagueCode, favouriteTeam);
}

// The favourite plays another competition's fixture within `days` of this kickoff: any other
// scanned fixture (any league code, different from this one) with the same team on either side.
export function hasCongestion(input: { leagueCode: string; favouriteTeam: string | null; kickoff: string; allFixtures: FixtureInfo[]; days: number }): boolean {
  const { leagueCode, favouriteTeam, kickoff, allFixtures, days } = input;
  if (!favouriteTeam) return false;
  const team = canonicalTeamName(favouriteTeam);
  const ko = new Date(kickoff).getTime();
  const windowMs = days * 24 * 60 * 60 * 1000;
  return allFixtures.some((f) => {
    if (f.leagueCode === leagueCode) return false;
    const inFixture = canonicalTeamName(f.home.name) === team || canonicalTeamName(f.away.name) === team;
    if (!inFixture) return false;
    return Math.abs(new Date(f.kickoff).getTime() - ko) <= windowMs;
  });
}

export function trapTags(input: {
  leagueCode: string;
  home: string;
  away: string;
  homeRow: StandingRow | undefined;
  awayRow: StandingRow | undefined;
  totalTeams: number;
  favouriteTeam: string | null;
  kickoff: string;
  allFixtures: FixtureInfo[];
  sixPointerBottomN: number;
  congestionDays: number;
}): string[] {
  const tags: string[] = [];
  if (isDerby(input.leagueCode, input.home, input.away)) tags.push(TRAP.derby);
  if (isSixPointer(input.homeRow, input.awayRow, input.totalTeams, input.sixPointerBottomN)) tags.push(TRAP.sixPointer);
  if (isPromotedFavourite(input.leagueCode, input.favouriteTeam)) tags.push(TRAP.promotedFavourite);
  if (hasCongestion({ leagueCode: input.leagueCode, favouriteTeam: input.favouriteTeam, kickoff: input.kickoff, allFixtures: input.allFixtures, days: input.congestionDays })) tags.push(TRAP.congestion);
  return tags;
}
