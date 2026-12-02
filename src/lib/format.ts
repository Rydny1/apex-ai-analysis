// Number and time formatting shared by the run pages. Numbers are the product, so one
// place decides how a percentage, a price and a kickoff time look.
export const pct = (p: number | null | undefined, digits = 1): string => (p === null || p === undefined ? '-' : `${(p * 100).toFixed(digits)}%`);
export const price = (o: number | null | undefined): string => (o === null || o === undefined ? 'no price' : o.toFixed(2));
// Profit as a share of the bankroll, for pages that do not know the admin's bankroll.
export const bankrollPct = (p: number): string => `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;

export function rigaTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function rigaDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Riga', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
