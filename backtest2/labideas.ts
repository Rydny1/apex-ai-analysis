import type { Ctx } from './labctx';
import { powerDevig } from './lib';
export interface Idea { id: number; name: string; why: string; sel: (c: Ctx) => boolean }
const mid = (t: import('./features').TeamSt, lo: number, hi: number, gap: number) => t.rank >= lo && t.rank <= hi && t.p4 - t.pts >= gap && t.pts - t.pRel >= gap;
export const IDEAS: Idea[] = [
  { id: 1, name: 'Dead-rubber Over 2.5 (late season, both mid-table)', why: 'No tag used table position with games left; neither side has anything at stake.',
    sel: (c) => c.mkt === 'O' && ['E0', 'SP1', 'D1', 'I1', 'F1'].includes(c.league) && !!c.h && !!c.a && c.tableOk && c.h.g / (c.h.g + c.h.left) >= 0.8 && c.a.g / (c.a.g + c.a.left) >= 0.8 && mid(c.h, 8, 14, 6) && mid(c.a, 8, 14, 6) && c.odds >= 1.7 && c.odds <= 2.3 },
  { id: 2, name: 'Home favourite 1.30-1.70 vs a tired away side (played 2 in last 6 days), home rested 5+ days', why: 'Objective schedule fact not yet used; clear rest gap on top of a short-priced favourite.',
    sel: (c) => c.mkt === 'H' && c.odds >= 1.3 && c.odds <= 1.7 && !!c.h && !!c.a && c.a.played2in6 && !c.h.played2in6 && c.h.rest !== null && c.h.rest >= 5 },
  { id: 3, name: 'Back home team after 3 straight league losses, odds 1.60-2.40, 25%+ of season played', why: 'Market may overreact to a losing streak; flag is common enough for 150+ bets.',
    sel: (c) => c.mkt === 'H' && !!c.h && c.h.lost3 && c.odds >= 1.6 && c.odds <= 2.4 && c.h.g / (c.h.g + c.h.left || 1) >= 0.25 },
  { id: 4, name: 'Draw when expected goals <= 2.40, home/away chances within 0.06, draw odds 3.10-3.90', why: 'Draw market untested; mirrors the low-scoring E1 under cell.',
    sel: (c) => { if (c.mkt !== 'D' || !c.m.x12 || c.eT === null) return false; const [h, , a] = powerDevig([c.m.x12.h, c.m.x12.d, c.m.x12.a]); return c.eT <= 2.4 && Math.abs(h - a) <= 0.06 && c.odds >= 3.1 && c.odds <= 3.9; } },
  { id: 5, name: 'Lower leagues: home at AH 0 (DNB), odds 1.70-2.30, home top 6, away bottom half, 25%+ played', why: 'Lower-league group rule on the draw-no-bet price; table gap on thin markets.',
    sel: (c) => c.mkt === 'AH' && c.line === 0 && c.group === 'lower' && c.tableOk && !!c.h && !!c.a && c.odds >= 1.7 && c.odds <= 2.3 && c.h.rank <= 6 && c.a.rank > c.a.n / 2 && c.h.g / (c.h.g + c.h.left || 1) >= 0.25 },
  { id: 6, name: 'AH underdog +1.5 when the favourite is <= 1.30, dog odds 1.80-2.20', why: 'Short favourites looked slightly underpriced; untested other side.',
    sel: (c) => (c.mkt === 'AH' || c.mkt === 'AA') && c.line === 1.5 && c.odds >= 1.8 && c.odds <= 2.2 && c.homeOdds !== null && c.awayOdds !== null && Math.min(c.homeOdds, c.awayOdds) <= 1.3 },
  { id: 7, name: 'Under 2.5 when the favourite is <= 1.30, under odds 2.00-2.60', why: 'Same structural claim as idea 6 on the goals market: blowouts overpriced.',
    sel: (c) => c.mkt === 'U' && c.odds >= 2.0 && c.odds <= 2.6 && c.homeOdds !== null && c.awayOdds !== null && Math.min(c.homeOdds, c.awayOdds) <= 1.3 },
  { id: 8, name: 'Lower leagues pooled: home favourite at 1.45-1.70, 25%+ of season played', why: 'Pooled lower-league version of the best untouched favourite cell.',
    sel: (c) => c.mkt === 'H' && ['E2', 'E3', 'SP2', 'I2', 'D2', 'F2'].includes(c.league) && c.isFav && c.odds >= 1.45 && c.odds <= 1.7 && !!c.h && c.h.g / (c.h.g + c.h.left || 1) >= 0.25 },
  { id: 9, name: 'Over 2.5, expected goals >= 3.1, N1/D1/D2/B1, April-May, over odds 1.65-2.00', why: 'Month-of-season effect on the goals market untested; late-season open play.',
    sel: (c) => c.mkt === 'O' && ['N1', 'D1', 'D2', 'B1'].includes(c.league) && (c.month === 4 || c.month === 5) && c.eT !== null && c.eT >= 3.1 && c.odds >= 1.65 && c.odds <= 2.0 },
  { id: 10, name: 'Lower leagues: home underdog AH +0.25 or +0.5, odds 1.85-2.15', why: 'Underdog side of the handicap in thin markets; wide net with no table filter.',
    sel: (c) => c.mkt === 'AH' && c.group === 'lower' && (c.line === 0.25 || c.line === 0.5) && c.odds >= 1.85 && c.odds <= 2.15 },
];
