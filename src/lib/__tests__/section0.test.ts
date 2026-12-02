import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { STAT_KEYS } from '../engine/apex-types';
import { MARKET_GROUPS, groupOf } from '../line-stats';

// Spec fixes from docs/BACKTEST_SPEC.md section 0.
describe('section 0 fixes', () => {
  it('Brazil is not a scanned league', () => {
    expect(config.leagues.map((l) => l.code)).not.toContain('BSA');
    expect(config.leagues.map((l) => l.oddsKey).join(' ')).not.toContain('brazil');
    expect(config.leagues).toHaveLength(9);
  });
  it('fouls and cards are not modelled', () => {
    expect(STAT_KEYS).toEqual(['goals', 'corners', 'sot']);
    expect(Object.keys(MARKET_GROUPS).some((k) => k.startsWith('CRD') || k.startsWith('FOUL'))).toBe(false);
    expect(groupOf('CRD_OU')).toBe('Other');
  });
});
