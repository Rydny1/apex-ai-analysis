// S3 (v6): from every bookmaker's quotes to one fair chance and one price per line.
//   fair chance = median over books of the power de-vigged chance (each book's own complete market)
//   price       = average over those books (what the backtest used), plus the best price on offer
// Only match result (1X2), total goals and Asian handicap. Nothing else was proven.
import type { NormQuote } from '../../data/odds';
import { lineKey } from '../../data/odds';
import { powerDevig } from './devig';

export interface V6Line {
  market: '1X2' | 'OU' | 'AH';
  line: number | null;
  side: string;
  p: number; // fair chance, 0..1
  avgOdds: number; // average price across books
  bestOdds: number;
  bestBook: string;
  nBooks: number;
}

const MARKETS = new Set(['1X2', 'OU', 'AH']);
const SIZE = (groupKey: string) => (groupKey.startsWith('1X2') ? 3 : 2);

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function buildV6Lines(raw: NormQuote[]): V6Line[] {
  const seen = new Set<string>();
  const quotes = raw.filter((q) => {
    if (!MARKETS.has(q.market)) return false;
    const k = `${q.book}||${lineKey(q.market, q.line, q.side)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const groups = new Map<string, NormQuote[]>();
  for (const q of quotes) {
    const k = `${q.book}||${q.groupKey}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(q);
  }
  const per = new Map<string, { q: NormQuote; p: number }[]>();
  for (const g of groups.values()) {
    if (g.length !== SIZE(g[0].groupKey)) continue; // an incomplete market cannot be de-vigged
    const fair = powerDevig(g.map((q) => q.odds));
    g.forEach((q, i) => {
      const k = lineKey(q.market, q.line, q.side);
      (per.get(k) ?? per.set(k, []).get(k)!).push({ q, p: fair[i] });
    });
  }
  const out: V6Line[] = [];
  for (const rows of per.values()) {
    const best = rows.reduce((a, b) => (b.q.odds > a.q.odds ? b : a));
    out.push({
      market: best.q.market as V6Line['market'],
      line: best.q.line,
      side: best.q.side,
      p: median(rows.map((r) => r.p)),
      avgOdds: rows.reduce((s, r) => s + r.q.odds, 0) / rows.length,
      bestOdds: best.q.odds,
      bestBook: best.q.book,
      nBooks: rows.length,
    });
  }
  return out;
}
