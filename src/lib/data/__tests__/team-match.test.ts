import { describe, expect, it } from 'vitest';
import { canonicalTeamName, matchFixtureToEvent, normaliseTeamName, teamSimilarity } from '../team-match';

describe('normaliseTeamName', () => {
  it('lowercases, strips accents, club tags and "&"', () => {
    expect(normaliseTeamName('Brighton & Hove Albion FC')).toBe('brighton and hove albion');
    expect(normaliseTeamName('Atlético Madrid')).toBe('atletico madrid');
    expect(normaliseTeamName('AFC Bournemouth')).toBe('bournemouth');
    expect(normaliseTeamName('1. FC Köln')).toBe('1 koln');
  });
});

describe('aliases', () => {
  it.each([
    ['Man Utd', 'Manchester United FC'],
    ['Inter', 'FC Internazionale Milano'],
    ['PSG', 'Paris Saint-Germain FC'],
    ['Atletico Madrid', 'Club Atlético de Madrid'],
    ['Spurs', 'Tottenham Hotspur FC'],
    ['Wolves', 'Wolverhampton Wanderers FC'],
    ['Bayern Munich', 'FC Bayern München'],
  ])('%s = %s', (a, b) => {
    expect(canonicalTeamName(a)).toBe(canonicalTeamName(b));
    expect(teamSimilarity(a, b)).toBe(1);
  });
  it('does not merge different clubs', () => {
    expect(teamSimilarity('Manchester United', 'Manchester City')).toBeLessThan(0.85);
    expect(teamSimilarity('Real Madrid', 'Real Sociedad')).toBeLessThan(0.85);
    expect(teamSimilarity('Atletico Madrid', 'Real Madrid')).toBeLessThan(0.85);
  });
  it('a one-word short form of a longer name scores 0.9', () => {
    expect(teamSimilarity('Braga', 'Sporting Braga')).toBe(1); // alias
    expect(teamSimilarity('Lens', 'Lens Athletic')).toBe(0.9);
  });
});

describe('matchFixtureToEvent', () => {
  const events = [
    { id: 'e1', home: 'Manchester United', away: 'Tottenham Hotspur', commence: '2026-12-02T19:45:00Z' },
    { id: 'e2', home: 'Manchester City', away: 'Arsenal', commence: '2026-12-02T20:00:00Z' },
  ];
  it('matches on aliases and kickoff', () => {
    const hit = matchFixtureToEvent({ home: 'Manchester United FC', away: 'Tottenham Hotspur FC', kickoff: '2026-12-02T19:45:00Z' }, events);
    expect(hit?.event.id).toBe('e1');
  });
  it('allows a kickoff difference up to 3 hours, refuses more', () => {
    expect(matchFixtureToEvent({ home: 'Man Utd', away: 'Spurs', kickoff: '2026-12-02T22:30:00Z' }, events)?.event.id).toBe('e1');
    expect(matchFixtureToEvent({ home: 'Man Utd', away: 'Spurs', kickoff: '2026-12-02T23:00:00Z' }, events)).toBeNull();
  });
  it('needs BOTH teams to match', () => {
    expect(matchFixtureToEvent({ home: 'Man Utd', away: 'Everton', kickoff: '2026-12-02T19:45:00Z' }, events)).toBeNull();
  });
  it('returns null for an unknown fixture instead of guessing', () => {
    expect(matchFixtureToEvent({ home: 'Girona', away: 'Getafe', kickoff: '2026-12-02T19:45:00Z' }, events)).toBeNull();
  });
});
