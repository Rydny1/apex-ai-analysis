import { describe, expect, it } from 'vitest';
import { hasCongestion, isPromotedFavourite, isSixPointer, trapTags } from '../traps';
import type { StandingRow } from '../../data/football-data-org';
import type { FixtureInfo } from '../apex-types';

const row = (position: number): StandingRow => ({ position, points: 0, playedGames: 0, goalsFor: 0, goalsAgainst: 0, team: { id: 1, name: 'x' } }) as StandingRow;

const fixture = (overrides: Partial<FixtureInfo>): FixtureInfo => ({
  fixtureId: '1',
  leagueCode: 'PL',
  leagueName: 'Premier League',
  home: { id: 1, name: 'Home' },
  away: { id: 2, name: 'Away' },
  kickoff: '2026-12-13T15:00:00Z',
  ...overrides,
});

describe('isSixPointer', () => {
  it('is true when both teams sit in the bottom N of a 20-team table', () => {
    expect(isSixPointer(row(16), row(19), 20, 6)).toBe(true);
  });
  it('is false when only one team is in the bottom N', () => {
    expect(isSixPointer(row(5), row(19), 20, 6)).toBe(false);
  });
  it('is false with no table data', () => {
    expect(isSixPointer(undefined, row(19), 20, 6)).toBe(false);
  });
});

describe('isPromotedFavourite', () => {
  it('is true for a team on this season\'s promoted list', () => {
    expect(isPromotedFavourite('PL', 'Ipswich Town')).toBe(true);
  });
  it('is false for a team not on the list', () => {
    expect(isPromotedFavourite('PL', 'Arsenal')).toBe(false);
  });
  it('is false with no favourite', () => {
    expect(isPromotedFavourite('PL', null)).toBe(false);
  });
});

describe('hasCongestion', () => {
  it('is true when the favourite plays another competition within the window', () => {
    const fixtures = [fixture({ fixtureId: '2', leagueCode: 'CL', home: { id: 3, name: 'Arsenal' }, away: { id: 4, name: 'Someone' }, kickoff: '2026-12-11T20:00:00Z' })];
    expect(hasCongestion({ leagueCode: 'PL', favouriteTeam: 'Arsenal', kickoff: '2026-12-13T15:00:00Z', allFixtures: fixtures, days: 3 })).toBe(true);
  });
  it('is false when the other fixture is in the same league', () => {
    const fixtures = [fixture({ fixtureId: '2', leagueCode: 'PL', home: { id: 3, name: 'Arsenal' }, away: { id: 4, name: 'Someone' }, kickoff: '2026-12-11T20:00:00Z' })];
    expect(hasCongestion({ leagueCode: 'PL', favouriteTeam: 'Arsenal', kickoff: '2026-12-13T15:00:00Z', allFixtures: fixtures, days: 3 })).toBe(false);
  });
  it('is false when the other fixture is outside the window', () => {
    const fixtures = [fixture({ fixtureId: '2', leagueCode: 'CL', home: { id: 3, name: 'Arsenal' }, away: { id: 4, name: 'Someone' }, kickoff: '2026-12-01T20:00:00Z' })];
    expect(hasCongestion({ leagueCode: 'PL', favouriteTeam: 'Arsenal', kickoff: '2026-12-13T15:00:00Z', allFixtures: fixtures, days: 3 })).toBe(false);
  });
});

describe('trapTags', () => {
  it('finds none of the four tags for a routine mid-table match', () => {
    const tags = trapTags({
      leagueCode: 'PL',
      home: 'Bournemouth',
      away: 'Brentford',
      homeRow: row(9),
      awayRow: row(10),
      totalTeams: 20,
      favouriteTeam: 'Bournemouth',
      kickoff: '2026-12-13T15:00:00Z',
      allFixtures: [],
      sixPointerBottomN: 6,
      congestionDays: 3,
    });
    expect(tags).toEqual([]);
  });

  it('tags a derby between two known rivals', () => {
    const tags = trapTags({
      leagueCode: 'PL',
      home: 'Arsenal',
      away: 'Tottenham Hotspur',
      homeRow: row(3),
      awayRow: row(6),
      totalTeams: 20,
      favouriteTeam: 'Arsenal',
      kickoff: '2026-12-13T15:00:00Z',
      allFixtures: [],
      sixPointerBottomN: 6,
      congestionDays: 3,
    });
    expect(tags).toContain('derby');
  });
});
