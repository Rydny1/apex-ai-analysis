import { describe, expect, it } from 'vitest';
import { cleanRows, researchSchema, seasonStart } from '../research';
import { computeWindow } from '../window';

const today = new Date('2026-11-29T12:00:00Z');
const kickoff = new Date('2026-12-02T19:45:00Z');
const row = (over: Record<string, unknown>) => ({
  date: '2026-11-22',
  opponent: 'Chelsea',
  venue: 'H',
  goals_for: 2,
  goals_against: 1,
  corners_for: 6,
  corners_against: 4,
  sot_for: 5,
  sot_against: 3,
  yellow_for: 2,
  red_for: 0,
  yellow_against: 1,
  red_against: 0,
  fouls_for: 11,
  fouls_against: 13,
  ...over,
});
const parse = (rows: Record<string, unknown>[]) => researchSchema.parse({ home_matches: rows }).home_matches;
const empty = { goals_for: null, goals_against: null, corners_for: null, corners_against: null, sot_for: null, sot_against: null, yellow_for: null, yellow_against: null, fouls_for: null, fouls_against: null };

describe('research cleaning', () => {
  it('keeps a good row and builds card totals (yellow + red)', () => {
    const { rows, dropped } = cleanRows(parse([row({ red_for: 1 })]), { leagueCode: 'PL', today, kickoff });
    expect(dropped).toBe(0);
    expect(rows[0].values.cards).toEqual({ for: 3, against: 1 });
    expect(rows[0].values.corners).toEqual({ for: 6, against: 4 });
    expect(rows[0].venue).toBe('H');
  });
  it('drops rows from the previous season (Europe starts 1 July)', () => {
    expect(seasonStart('PL', today).toISOString().slice(0, 10)).toBe('2026-07-01');
    const { rows, dropped } = cleanRows(parse([row({ date: '2026-05-10' })]), { leagueCode: 'PL', today, kickoff });
    expect(rows).toHaveLength(0);
    expect(dropped).toBe(1);
  });
  it('Brazil is a calendar-year season', () => {
    expect(seasonStart('BSA', today).toISOString().slice(0, 10)).toBe('2026-01-01');
  });
  it('drops impossible values (keeping the rest of the row) and a row with nothing usable', () => {
    const { rows } = cleanRows(parse([row({ corners_for: 90, date: '2026-11-20' }), row({ date: '2026-11-18', ...empty })]), { leagueCode: 'PL', today, kickoff });
    expect(rows).toHaveLength(1);
    expect(rows[0].values.corners).toBeUndefined();
    expect(rows[0].values.goals).toBeDefined();
  });
  it('drops duplicates and rows dated after today or after kickoff', () => {
    const { rows, dropped } = cleanRows(parse([row({}), row({}), row({ date: '2026-12-05', opponent: 'Everton' })]), { leagueCode: 'PL', today, kickoff });
    expect(rows).toHaveLength(1);
    expect(dropped).toBe(2);
  });
  it('returns the 10 most recent rows, newest first, and coerces numbers sent as text', () => {
    const many = Array.from({ length: 14 }, (_, i) => row({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, opponent: `Team ${i}`, goals_for: '2' }));
    const { rows } = cleanRows(parse(many), { leagueCode: 'PL', today, kickoff });
    expect(rows).toHaveLength(10);
    expect(rows[0].date).toBe('2026-11-14');
    expect(rows[0].values.goals).toEqual({ for: 2, against: 1 });
  });
});

describe('run window', () => {
  it('manual run covers the next 4 days', () => {
    const w = computeWindow(new Date('2026-11-29T10:00:00Z'), 'manual');
    expect(w.to.toISOString()).toBe('2026-12-03T10:00:00.000Z');
  });
  it('Tuesday cron covers Tue to Fri, Friday cron covers Fri to Mon', () => {
    expect(computeWindow(new Date('2026-12-01T06:00:00Z'), 'cron').to.toISOString().slice(0, 10)).toBe('2026-12-04');
    expect(computeWindow(new Date('2026-12-04T06:00:00Z'), 'cron').to.toISOString().slice(0, 10)).toBe('2026-12-07');
  });
  it('a cron run on any other weekday falls back to 4 days', () => {
    expect(computeWindow(new Date('2026-12-02T06:00:00Z'), 'cron').to.toISOString()).toBe('2026-12-06T06:00:00.000Z');
  });
});
