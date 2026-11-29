// Removes the book's margin (the "overround") so the implied probabilities of every
// outcome in a market sum to exactly 100% instead of, say, 106%. Needs the odds for
// every outcome in the market. Returns percentages (0-100) in the input order.
export function devigImpliedProbabilities(decimalOddsList: number[]): number[] {
  const rawProbabilities = decimalOddsList.map((odds) => 1 / odds);
  const overround = rawProbabilities.reduce((sum, p) => sum + p, 0);
  return rawProbabilities.map((p) => (p / overround) * 100);
}

// Break-even probability of a price, 0..1: the share of bets you must win at these
// odds just to not lose money.
export function breakEven(decimalOdds: number): number {
  return 1 / decimalOdds;
}
