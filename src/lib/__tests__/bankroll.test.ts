import { describe, expect, it } from 'vitest';
import { money, parseBankroll, plLabel, plPctLabel, stakeLabel } from '../bankroll';

describe('bankroll (hand-checked)', () => {
  it('2% of 500 is 10 euro', () => expect(stakeLabel(2, 500)).toBe('€10 (2%)'));
  it('1.5% of 250 is 3.75 euro', () => expect(stakeLabel(1.5, 250)).toBe('€3.75 (1.5%)'));
  it('0.5% of 100 is 0.50', () => expect(stakeLabel(0.5, 100)).toBe('€0.50 (0.5%)'));
  it('profit is signed', () => {
    expect(plLabel(0.9, 500)).toBe('+€4.50 (+0.9%)');
    expect(plLabel(-2, 500)).toBe('-€10 (-2%)');
    expect(plLabel(0, 500)).toBe('€0 (0%)');
  });
  it('thousands separator', () => expect(money(1250)).toBe('€1,250'));
  it('percent only label', () => expect(plPctLabel(3.456)).toBe('+3.46%'));
  it('parses typed amounts', () => {
    expect(parseBankroll('1,250.50')).toBe(1250.5);
    expect(parseBankroll(500)).toBe(500);
    expect(parseBankroll('€ 80')).toBe(80);
  });
  it('rejects junk', () => {
    expect(parseBankroll('abc')).toBeNull();
    expect(parseBankroll(0)).toBeNull();
    expect(parseBankroll(-5)).toBeNull();
    expect(parseBankroll(1e12)).toBeNull();
    expect(parseBankroll(null)).toBeNull();
  });
});
