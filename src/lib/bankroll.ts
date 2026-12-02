// Stakes and profit as money. The engine works in "% of bankroll" (a stake of 2 means 2% of
// the bankroll). The admin sets the bankroll in the app; everything shown to the admin is money
// plus the percent, for example "€10 (2%)" on a €500 bankroll. Pure, so it is unit tested.

// Seeds the field so it is not empty. It is not an assumption about the real bankroll.
export const DEFAULT_BANKROLL = 100;
export const MAX_BANKROLL = 10_000_000;

// Accepts a number or a string like "1,250.50". Returns null when it is not a usable amount.
export function parseBankroll(input: unknown): number | null {
  const n = typeof input === 'number' ? input : typeof input === 'string' ? Number(input.replace(/[\s,€]/g, '')) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > MAX_BANKROLL) return null;
  return Math.round(n * 100) / 100;
}

// "€10", "€10.50", "€1,250". Whole euros drop the cents.
export function money(amount: number, signed = false): string {
  const sign = amount < 0 ? '-' : signed && amount > 0 ? '+' : '';
  const abs = Math.abs(amount);
  const rounded = Math.round(abs * 100) / 100;
  const text = Number.isInteger(rounded) ? rounded.toLocaleString('en-GB') : rounded.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}€${text}`;
}

const trimPct = (p: number): string => `${Math.round(p * 100) / 100}%`;

// A stake of `stakePct` % of the bankroll: "€10 (2%)".
export function stakeLabel(stakePct: number, bankroll: number): string {
  return `${money((stakePct / 100) * bankroll)} (${trimPct(stakePct)})`;
}

// Profit or loss of `pct` % of the bankroll: "+€4.50 (+0.9%)".
export function plLabel(pct: number, bankroll: number): string {
  const p = Math.round(pct * 100) / 100;
  return `${money((p / 100) * bankroll, true)} (${p > 0 ? '+' : ''}${trimPct(p)})`;
}

// Same, as % only, for public pages that never see the admin's bankroll.
export function plPctLabel(pct: number): string {
  const p = Math.round(pct * 100) / 100;
  return `${p > 0 ? '+' : ''}${trimPct(p)}`;
}
