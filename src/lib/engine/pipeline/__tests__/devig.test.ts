import { describe, expect, it } from 'vitest';
import { breakEven, devigImpliedProbabilities } from '../devig';

describe('de-vig', () => {
  it('odds 2.00 / 3.50 / 4.00: raw 50 + 28.571 + 25 = 103.571 -> 48.276 / 27.586 / 24.138', () => {
    const [h, d, a] = devigImpliedProbabilities([2.0, 3.5, 4.0]);
    expect(h).toBeCloseTo(48.2759, 3);
    expect(d).toBeCloseTo(27.5862, 3);
    expect(a).toBeCloseTo(24.1379, 3);
    expect(h + d + a).toBeCloseTo(100, 9);
  });
  it('a fair two-way market 1.90 / 1.90 is 50 / 50', () => {
    const [a, b] = devigImpliedProbabilities([1.9, 1.9]);
    expect(a).toBeCloseTo(50, 9);
    expect(b).toBeCloseTo(50, 9);
  });
  it('break-even of odds 1.25 is 80%', () => {
    expect(breakEven(1.25)).toBeCloseTo(0.8, 12);
  });
});
