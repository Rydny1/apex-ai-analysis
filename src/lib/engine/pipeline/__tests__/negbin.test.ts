import { describe, expect, it } from 'vitest';
import { compare, convolve, negBinPmfArray, poissonPmfArray, probOver, probUnder } from '../negbin';

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const meanOf = (pmf: number[]) => pmf.reduce((s, p, k) => s + p * k, 0);
const varOf = (pmf: number[]) => {
  const m = meanOf(pmf);
  return pmf.reduce((s, p, k) => s + p * (k - m) ** 2, 0);
};

describe('negative binomial', () => {
  it('mu=10, phi=1.25 -> r=40, p=0.8: P(0) = 0.8^40 and P(1) = P(0) x 40 x 0.2', () => {
    const pmf = negBinPmfArray(10, 1.25);
    expect(pmf[0]).toBeCloseTo(Math.pow(0.8, 40), 10); // 1.3292e-4
    expect(pmf[1]).toBeCloseTo(Math.pow(0.8, 40) * 40 * 0.2, 10);
  });
  it('sums to 1 with the requested mean and variance = phi x mean', () => {
    const pmf = negBinPmfArray(10, 1.25);
    expect(sum(pmf)).toBeCloseTo(1, 6);
    expect(meanOf(pmf)).toBeCloseTo(10, 4);
    expect(varOf(pmf)).toBeCloseTo(12.5, 2);
  });
  it('is wider than a Poisson with the same mean', () => {
    expect(varOf(negBinPmfArray(5, 1.4))).toBeGreaterThan(varOf(poissonPmfArray(5)) + 1);
  });
  it('phi at or below 1 is exactly Poisson', () => {
    const nb = negBinPmfArray(4, 1);
    const po = poissonPmfArray(4);
    nb.forEach((p, i) => expect(p).toBeCloseTo(po[i], 12));
  });
  it('convolution of two Poissons is Poisson with the summed mean', () => {
    const total = convolve(poissonPmfArray(2.5, 30), poissonPmfArray(3.5, 30));
    const direct = poissonPmfArray(6, 60);
    for (let k = 0; k < 20; k++) expect(total[k]).toBeCloseTo(direct[k], 8);
  });
  it('over + under = 1 and Over 9.5 matches the tail sum', () => {
    const pmf = negBinPmfArray(10, 1.25);
    expect(probOver(pmf, 9.5) + probUnder(pmf, 9.5)).toBeCloseTo(1, 12);
    let tail = 0;
    for (let k = 10; k < pmf.length; k++) tail += pmf[k];
    expect(probOver(pmf, 9.5)).toBeCloseTo(tail, 9);
  });
  it('compare: win + tie + loss = 1, symmetric inputs give symmetric wins', () => {
    const x = negBinPmfArray(5, 1.2);
    const r = compare(x, x);
    expect(r.xWins + r.tie + r.yWins).toBeCloseTo(1, 6);
    expect(r.xWins).toBeCloseTo(r.yWins, 9);
  });
});
