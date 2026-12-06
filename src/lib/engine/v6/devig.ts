// Power de-vig (APEX v6, backtest 2). Takes the decimal odds of ONE complete market from
// ONE bookmaker and returns fair chances that sum to 1. The power method takes a bigger
// bite out of long shots than the plain "divide by the total" method, which is the right
// way round: bookmakers load their margin onto the outsiders.
export function powerDevig(odds: number[]): number[] {
  const r = odds.map((o) => 1 / o);
  const s = r.reduce((a, b) => a + b, 0);
  if (s <= 1 + 1e-12) return r.map((x) => x / s);
  let lo = 1;
  let hi = 30;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const v = r.reduce((a, x) => a + Math.pow(x, mid), 0);
    if (v > 1) lo = mid;
    else hi = mid;
  }
  const k = (lo + hi) / 2;
  const p = r.map((x) => Math.pow(x, k));
  const t = p.reduce((a, b) => a + b, 0);
  return p.map((x) => x / t);
}
