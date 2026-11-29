import { describe, expect, it } from 'vitest';
import { matchExpectation, mean, shrunkRate, variance } from '../shrinkage';

describe('shrinkage', () => {
  it('n=10, team 2.0, league 1.0, k=5 -> (20 + 5) / 15', () => {
    expect(shrunkRate(10, 2.0, 1.0, 5)).toBeCloseTo(25 / 15, 6);
  });
  it('n=5, team 3, league 1, k=5 -> halfway: (15 + 5) / 10 = 2', () => {
    expect(shrunkRate(5, 3, 1, 5)).toBeCloseTo(2, 6);
  });
  it('no sample falls back to the league mean', () => {
    expect(shrunkRate(0, NaN, 1.3, 5)).toBe(1.3);
    expect(shrunkRate(0, 9, 1.3, 5)).toBe(1.3);
  });
  it('a huge sample is barely shrunk', () => {
    expect(shrunkRate(500, 2, 1, 5)).toBeGreaterThan(1.99);
  });
  it('mean and sample variance', () => {
    expect(mean([2, 4, 6])).toBe(4);
    expect(variance([2, 4, 6])).toBe(4); // (4+0+4)/2
  });
  it('an average team vs an average opponent gets exactly the venue league mean', () => {
    expect(matchExpectation({ venueLeagueMean: 1.5, teamAttack: 1.35, opponentConcede: 1.35, leagueNeutralMean: 1.35 })).toBeCloseTo(1.5, 9);
  });
  it('a team that scores 20% more vs a leaky defence (+10%) -> 1.5 x 1.2 x 1.1 = 1.98', () => {
    expect(matchExpectation({ venueLeagueMean: 1.5, teamAttack: 1.2, opponentConcede: 1.1, leagueNeutralMean: 1 })).toBeCloseTo(1.98, 9);
  });
});
