import { describe, expect, it } from 'vitest';
import { buildConsensus, lineKey, normaliseEventQuotes, type OddsEvent } from '../odds';

const event = (bookmakers: OddsEvent['bookmakers']): OddsEvent => ({ id: 'ev', commence_time: '2026-12-02T20:00:00Z', home_team: 'Arsenal', away_team: 'Chelsea', bookmakers });
const book = (title: string, markets: OddsEvent['bookmakers'][number]['markets']) => ({ key: title.toLowerCase(), title, last_update: '2026-12-01T10:00:00Z', markets });

describe('odds normalisation and consensus', () => {
  const ev = event([
    book('A', [
      { key: 'h2h', outcomes: [{ name: 'Arsenal', price: 2.0 }, { name: 'Draw', price: 3.5 }, { name: 'Chelsea', price: 4.0 }] },
      { key: 'totals', outcomes: [{ name: 'Over', price: 1.9, point: 2.5 }, { name: 'Under', price: 1.9, point: 2.5 }] },
      { key: 'spreads', outcomes: [{ name: 'Arsenal', price: 1.95, point: -0.5 }, { name: 'Chelsea', price: 1.85, point: 0.5 }] },
    ]),
    book('B', [
      { key: 'h2h', outcomes: [{ name: 'Arsenal', price: 2.1 }, { name: 'Draw', price: 3.4 }, { name: 'Chelsea', price: 3.8 }] },
      { key: 'totals', outcomes: [{ name: 'Over', price: 2.0, point: 2.5 }] }, // incomplete market: cannot be de-vigged
    ]),
  ]);
  const quotes = normaliseEventQuotes(ev);
  const consensus = buildConsensus(quotes);

  it('maps provider markets to our market ids and sides', () => {
    const keys = new Set(quotes.map((q) => lineKey(q.market, q.line, q.side)));
    expect(keys.has('1X2||home')).toBe(true);
    expect(keys.has('1X2||draw')).toBe(true);
    expect(keys.has('OU|2.5|over')).toBe(true);
    expect(keys.has('AH|-0.5|home')).toBe(true);
    expect(keys.has('AH|0.5|away')).toBe(true);
  });
  it('best odds across books and the median', () => {
    const c = consensus.get(lineKey('1X2', null, 'home'))!;
    expect(c.bestOdds).toBe(2.1);
    expect(c.bestBook).toBe('B');
    expect(c.medianOdds).toBeCloseTo(2.05, 9);
    expect(c.nBooks).toBe(2);
  });
  it('book A de-vigged home probability is 0.482759 (hand check); consensus is the median of both books', () => {
    const a = 0.482759;
    const bRaw = [1 / 2.1, 1 / 3.4, 1 / 3.8];
    const b = bRaw[0] / bRaw.reduce((s, v) => s + v, 0);
    const c = consensus.get(lineKey('1X2', null, 'home'))!;
    expect(c.pBookie).toBeCloseTo((a + b) / 2, 5);
  });
  it('an incomplete market (one side only) is not de-vigged, but its price is kept', () => {
    const over = consensus.get(lineKey('OU', 2.5, 'over'))!;
    expect(over.pBookie).toBeCloseTo(0.5, 9); // only book A had both sides
    expect(over.bestOdds).toBe(2.0);
  });
});

describe('duplicate quotes (totals + alternate_totals, merged extra-market calls)', () => {
  const dupEvent = event([
    book('A', [
      { key: 'totals', outcomes: [{ name: 'Over', price: 1.9, point: 2.5 }, { name: 'Under', price: 1.9, point: 2.5 }] },
      { key: 'alternate_totals', outcomes: [{ name: 'Over', price: 1.9, point: 2.5 }, { name: 'Under', price: 1.9, point: 2.5 }, { name: 'Over', price: 1.3, point: 1.5 }, { name: 'Under', price: 3.4, point: 1.5 }] },
    ]),
  ]);
  it('the same 2.5 line from two markets still de-vigs (it is not seen as a four-sided market)', () => {
    const c = buildConsensus(normaliseEventQuotes(dupEvent));
    expect(c.get(lineKey('OU', 2.5, 'over'))!.pBookie).toBeCloseTo(0.5, 9);
    expect(c.get(lineKey('OU', 1.5, 'over'))!.pBookie).not.toBeNull();
  });
  it('merging the same quotes twice changes nothing', () => {
    const q = normaliseEventQuotes(dupEvent);
    const once = buildConsensus(q);
    const twice = buildConsensus([...q, ...q]);
    expect(twice.get(lineKey('OU', 2.5, 'over'))!.pBookie).toBe(once.get(lineKey('OU', 2.5, 'over'))!.pBookie);
    expect(twice.get(lineKey('OU', 2.5, 'over'))!.nBooks).toBe(1);
  });
});
