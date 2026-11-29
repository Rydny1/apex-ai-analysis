import { describe, expect, it } from 'vitest';
import { settleGoalLine, unitsFor } from '../settle-goals';

const L = (market: string, line: number | null, side: string) => ({ market, line, side });

describe('settle goal lines (hand-checked)', () => {
  it('1X2 and double chance on a 2-1 home win', () => {
    const s = { home: 2, away: 1 };
    expect(settleGoalLine(L('1X2', null, 'home'), s)).toBe('win');
    expect(settleGoalLine(L('1X2', null, 'draw'), s)).toBe('loss');
    expect(settleGoalLine(L('DC', null, '1X'), s)).toBe('win');
    expect(settleGoalLine(L('DC', null, 'X2'), s)).toBe('loss');
    expect(settleGoalLine(L('DC', null, '12'), s)).toBe('win');
  });
  it('draw no bet pushes on a draw', () => {
    expect(settleGoalLine(L('DNB', null, 'home'), { home: 1, away: 1 })).toBe('push');
    expect(settleGoalLine(L('DNB', null, 'away'), { home: 0, away: 1 })).toBe('win');
  });
  it('Asian handicap: half lines never push, whole lines can', () => {
    expect(settleGoalLine(L('AH', -0.5, 'home'), { home: 1, away: 0 })).toBe('win');
    expect(settleGoalLine(L('AH', 1.5, 'away'), { home: 2, away: 0 })).toBe('loss'); // 0 + 1.5 - 2 = -0.5
    expect(settleGoalLine(L('AH', 1.5, 'away'), { home: 2, away: 1 })).toBe('win'); // 1 + 1.5 - 2 = +0.5
  });
  it('Asian handicap whole line: 2-1 with home -1 is a push, 3-1 is a win, 1-1 is a loss', () => {
    expect(settleGoalLine(L('AH', -1, 'home'), { home: 2, away: 1 })).toBe('push');
    expect(settleGoalLine(L('AH', -1, 'home'), { home: 3, away: 1 })).toBe('win');
    expect(settleGoalLine(L('AH', -1, 'home'), { home: 1, away: 1 })).toBe('loss');
    expect(settleGoalLine(L('AH', 1, 'away'), { home: 2, away: 1 })).toBe('push');
  });
  it('quarter lines are not settled (null), never guessed', () => {
    expect(settleGoalLine(L('AH', -0.25, 'home'), { home: 1, away: 0 })).toBeNull();
  });
  it('totals: over 2.5 on 2-1 wins, over 3 on 2-1 pushes, under 2.5 on 2-1 loses', () => {
    expect(settleGoalLine(L('OU', 2.5, 'over'), { home: 2, away: 1 })).toBe('win');
    expect(settleGoalLine(L('OU', 3, 'over'), { home: 2, away: 1 })).toBe('push');
    expect(settleGoalLine(L('OU', 2.5, 'under'), { home: 2, away: 1 })).toBe('loss');
    expect(settleGoalLine(L('OU', 0.5, 'over'), { home: 0, away: 0 })).toBe('loss');
  });
  it('team totals use that team only', () => {
    expect(settleGoalLine(L('TT_HOME', 1.5, 'over'), { home: 2, away: 0 })).toBe('win');
    expect(settleGoalLine(L('TT_AWAY', 0.5, 'over'), { home: 2, away: 0 })).toBe('loss');
  });
  it('both teams to score', () => {
    expect(settleGoalLine(L('BTTS', null, 'yes'), { home: 1, away: 1 })).toBe('win');
    expect(settleGoalLine(L('BTTS', null, 'yes'), { home: 2, away: 0 })).toBe('loss');
    expect(settleGoalLine(L('BTTS', null, 'no'), { home: 2, away: 0 })).toBe('win');
  });
  it('win + over 1.5 and win + BTTS combos', () => {
    expect(settleGoalLine(L('WIN_O15', null, 'home'), { home: 1, away: 0 })).toBe('loss'); // only 1 goal
    expect(settleGoalLine(L('WIN_O15', null, 'home'), { home: 2, away: 0 })).toBe('win');
    expect(settleGoalLine(L('WIN_BTTS', null, 'away'), { home: 1, away: 2 })).toBe('win');
    expect(settleGoalLine(L('WIN_BTTS', null, 'away'), { home: 0, away: 2 })).toBe('loss');
  });
  it('stat markets cannot be settled from a score', () => {
    expect(settleGoalLine(L('CRN_OU', 9.5, 'over'), { home: 2, away: 1 })).toBeNull();
  });
});

describe('units', () => {
  it('win pays stake x (odds - 1), loss costs the stake, push is zero', () => {
    expect(unitsFor('win', 2, 1.5)).toBe(1);
    expect(unitsFor('loss', 2, 1.5)).toBe(-2);
    expect(unitsFor('push', 2, 1.5)).toBe(0);
  });
  it('a win with no recorded price has no unit value', () => {
    expect(unitsFor('win', 1, null)).toBeNull();
  });
});
