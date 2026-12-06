import { describe, expect, it } from 'vitest';
import { parseStage } from '../stage';

describe('parseStage', () => {
  it('reads the stage out of a progress line', () => {
    expect(parseStage('[ 25%] S5 news check')).toBe('S5 news check');
    expect(parseStage('  ARS: 5 matches in window')).toBeNull();
  });
});
