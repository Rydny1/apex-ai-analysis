// Lab context: every bettable line with the pre-match facts an idea may filter on.
import { Line, Match } from './lib';
import { build } from './engine';
import { buildFeatures, expGoals, Feat, TeamSt } from './features';
import { isDerby } from './tags';
import { BIG3 } from './edge';

export interface Ctx {
  l: Line; m: Match; league: string; group: 'top' | 'lower'; season: string; month: number; dow: number;
  mkt: string; odds: number; p: number; pc: number; edgeP: number; /* pc*odds-1 */ line: number | null;
  isFav: boolean; /* this side is the shorter-priced side of the match (1X2 H/A, AH/AA by line) */
  side: 'home' | 'away' | 'none'; eT: number | null; eGD: number | null; drawOdds: number | null; homeOdds: number | null; awayOdds: number | null;
  team: TeamSt | null; opp: TeamSt | null; h: TeamSt | null; a: TeamSt | null; frac: number | null; /* share of season played by the bet team */
  derby: boolean; big3: boolean; tableOk: boolean; ovr: number; /* the market's margin on this line group */
}
let cache: { ctxs: Ctx[]; matches: Match[] } | null = null;
export function labData() {
  if (cache) return cache;
  const B = build(); const feats = buildFeatures(B.matches);
  const ctxs: Ctx[] = [];
  const byM = new Map<string, Line[]>(); for (const l of B.lines) (byM.get(l.m.id) ?? byM.set(l.m.id, []).get(l.m.id)!).push(l);
  for (const m of B.matches) {
    const ls = byM.get(m.id) ?? []; const f: Feat | undefined = feats.get(m.id); const ex = expGoals(m);
    const hOdds = m.x12?.h ?? null, aOdds = m.x12?.a ?? null; const d = new Date(m.day * 86400000);
    for (const l of ls) {
      const side: Ctx['side'] = l.mkt === 'H' || l.mkt === 'AH' ? 'home' : l.mkt === 'A' || l.mkt === 'AA' ? 'away' : 'none';
      let isFav = false;
      if (l.mkt === 'H') isFav = !!hOdds && !!aOdds && hOdds <= aOdds; else if (l.mkt === 'A') isFav = !!hOdds && !!aOdds && aOdds < hOdds;
      else if (l.mkt === 'AH') isFav = (l.line as number) <= 0; else if (l.mkt === 'AA') isFav = (l.line as number) < 0;
      const team = f ? (side === 'home' ? f.h : side === 'away' ? f.a : null) : null; const opp = f ? (side === 'home' ? f.a : side === 'away' ? f.h : null) : null;
      const tot = team ? team.g + team.left : 0;
      ctxs.push({
        l, m, league: m.league, group: m.group, season: m.season, month: d.getUTCMonth() + 1, dow: d.getUTCDay(), mkt: l.mkt, odds: l.odds, p: l.p, pc: l.pc ?? l.p, edgeP: (l.pc ?? l.p) * l.odds - 1, line: l.line,
        isFav, side, eT: ex?.eT ?? null, eGD: ex?.eGD ?? null, drawOdds: m.x12?.d ?? null, homeOdds: hOdds, awayOdds: aOdds, team, opp, h: f?.h ?? null, a: f?.a ?? null, frac: team && tot ? team.g / tot : null,
        derby: isDerby(m), big3: BIG3.includes(m.home) || BIG3.includes(m.away), tableOk: f?.tableOk ?? false, ovr: 0,
      });
    }
  }
  cache = { ctxs, matches: B.matches }; return cache;
}
