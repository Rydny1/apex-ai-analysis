// Corners, shots on target, cards and fouls spread wider than a Poisson: busy
// matches and quiet ones are both more common than the Poisson thinks. The
// negative binomial adds that extra spread.
//
// We parameterise by the mean `mu` and the variance ratio `phi` (variance = phi * mu,
// phi = 1 is plain Poisson, phi > 1 is wider). The classic parameters follow:
//   r = mu / (phi - 1),   p = r / (r + mu)
// and the probabilities come from a stable recurrence:
//   P(0) = p^r,   P(k+1) = P(k) * (k + r) / (k + 1) * (1 - p)

export const MAX_PMF_SIZE = 61; // 0..60 events covers every stat we model (fouls top out ~40)

export function poissonPmfArray(mu: number, maxK = MAX_PMF_SIZE - 1): number[] {
  const out: number[] = new Array(maxK + 1).fill(0);
  if (mu <= 0) {
    out[0] = 1;
    return out;
  }
  out[0] = Math.exp(-mu);
  for (let k = 0; k < maxK; k++) out[k + 1] = (out[k] * mu) / (k + 1);
  return out;
}

export function negBinPmfArray(mu: number, phi: number, maxK = MAX_PMF_SIZE - 1): number[] {
  if (mu <= 0) return poissonPmfArray(0, maxK);
  if (phi <= 1.0001) return poissonPmfArray(mu, maxK);
  const r = mu / (phi - 1);
  const p = r / (r + mu);
  const out: number[] = new Array(maxK + 1).fill(0);
  out[0] = Math.pow(p, r);
  for (let k = 0; k < maxK; k++) out[k + 1] = (out[k] * (k + r)) / (k + 1) * (1 - p);
  return out;
}

// Distribution of X + Y for independent X, Y (match total from the two teams).
export function convolve(a: number[], b: number[]): number[] {
  const out: number[] = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 0) continue;
    for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
  }
  return out;
}

// P(X > line) for a half line like 9.5 (no push possible).
export function probOver(pmf: number[], line: number): number {
  const cut = Math.floor(line); // 9.5 -> values 10+ win
  let below = 0;
  for (let k = 0; k <= cut && k < pmf.length; k++) below += pmf[k];
  return Math.min(1, Math.max(0, 1 - below));
}

export function probUnder(pmf: number[], line: number): number {
  return 1 - probOver(pmf, line);
}

// P(X > Y) and P(X = Y) and P(X < Y) for independent X, Y.
export function compare(x: number[], y: number[]): { xWins: number; tie: number; yWins: number } {
  let xWins = 0;
  let tie = 0;
  let yWins = 0;
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < y.length; j++) {
      const p = x[i] * y[j];
      if (i > j) xWins += p;
      else if (i === j) tie += p;
      else yWins += p;
    }
  }
  return { xWins, tie, yWins };
}
