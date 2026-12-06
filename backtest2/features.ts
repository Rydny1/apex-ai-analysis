// Pre-match features per match, built ONLY from matches on earlier days (no peeking).
// Used by tags (TAGS.md), the Lab, and the leak test.
import { Match, powerDevig } from './lib';

export interface TeamSt {
  pts: number; gd: number; gf: number; g: number; left: number; n: number; rank: number;
  leaderPts: number; secondPts: number; p4: number; p7: number; pRel: number; // points of 4th, 7th, rank N-3
  rest: number | null; // days since last league match in this season
  played2in6: boolean; lost3: boolean; won5: boolean; promoted: boolean | null; // null = unknown (no direct previous file)
  last5pts: number | null; // points in last 5 league matches
}
export interface Feat { h: TeamSt; a: TeamSt; tableOk: boolean }

const SEASON_ORDER = ['1617', '1718', '1819', '2122', '2223', '2324', '2425', '2526', '2627'];
const DIRECT_PREV: Record<string, string | null> = { '1617': null, '1718': '1617', '1819': '1718', '2122': null, '2223': '2122', '2324': '2223', '2425': '2324', '2526': '2425', '2627': '2526' };
export const NO_TABLE = new Set(['SC0', 'SC1', 'B1', 'G1']);

export function buildFeatures(all: Match[]): Map<string, Feat> {
  const out = new Map<string, Feat>();
  const groups = new Map<string, Match[]>();
  for (const m of all) { const k = m.league + '|' + m.season; (groups.get(k) ?? groups.set(k, []).get(k)!).push(m); }
  const teamsOf = (lg: string, s: string): Set<string> | null => {
    const g = groups.get(lg + '|' + s); if (!g) return null; const t = new Set<string>(); for (const m of g) { t.add(m.home); t.add(m.away); } return t;
  };
  for (const [key, ms] of groups) {
    const [lg, season] = key.split('|');
    const teams = teamsOf(lg, season)!; const N = teams.size;
    const total = new Map<string, number>(); for (const m of ms) { total.set(m.home, (total.get(m.home) ?? 0) + 1); total.set(m.away, (total.get(m.away) ?? 0) + 1); }
    // POST-REVIEW FIX (reviewer milestone 1): a season still in progress (2026/27) has fewer matches in the file than the real
    // fixture list. For double round-robin leagues the real total is 2*(N-1), known in advance.
    if (!NO_TABLE.has(lg)) for (const t of teams) total.set(t, 2 * (N - 1));
    const prevS = DIRECT_PREV[season]; const prevT = prevS ? teamsOf(lg, prevS) : null;
    const st = new Map<string, { pts: number; gd: number; gf: number; g: number; days: number[]; res: ('W' | 'D' | 'L')[]; ptsList: number[] }>();
    for (const t of teams) st.set(t, { pts: 0, gd: 0, gf: 0, g: 0, days: [], res: [], ptsList: [] });
    const sorted = [...ms].sort((a, b) => a.day - b.day || a.ms - b.ms);
    let i = 0;
    while (i < sorted.length) {
      let j = i; while (j < sorted.length && sorted[j].day === sorted[i].day) j++;
      const day = sorted[i].day; const dayMs = sorted.slice(i, j);
      // table snapshot from matches before this day
      const tab = [...teams].map((t) => ({ t, ...st.get(t)! })).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
      const rankOf = new Map<string, number>(); tab.forEach((x, k) => rankOf.set(x.t, k + 1));
      const P = (r: number) => tab[Math.min(tab.length, Math.max(1, r)) - 1].pts;
      const mk = (t: string): TeamSt => {
        const s = st.get(t)!; const rest = s.days.length ? day - s.days[s.days.length - 1] : null;
        const last = s.res.slice(-5);
        return {
          pts: s.pts, gd: s.gd, gf: s.gf, g: s.g, left: (total.get(t) ?? 0) - s.g, n: N, rank: rankOf.get(t)!, leaderPts: P(1), secondPts: P(2), p4: P(4), p7: P(7), pRel: P(N - 3),
          rest, played2in6: s.days.filter((d) => day - d >= 1 && day - d <= 6).length >= 2,
          lost3: s.res.length >= 3 && s.res.slice(-3).every((x) => x === 'L'), won5: s.res.length >= 5 && last.every((x) => x === 'W'),
          promoted: prevT ? !prevT.has(t) : null, last5pts: s.res.length >= 5 ? s.ptsList.slice(-5).reduce((a, b) => a + b, 0) : null,
        };
      };
      for (const m of dayMs) out.set(m.id, { h: mk(m.home), a: mk(m.away), tableOk: !NO_TABLE.has(lg) });
      for (const m of dayMs) {
        const upd = (t: string, gf: number, ga: number) => {
          const s = st.get(t)!; s.g++; s.gf += gf; s.gd += gf - ga; const pt = gf > ga ? 3 : gf === ga ? 1 : 0; s.pts += pt; s.days.push(day);
          s.res.push(gf > ga ? 'W' : gf === ga ? 'D' : 'L'); s.ptsList.push(pt);
        };
        upd(m.home, m.hg, m.ag); upd(m.away, m.ag, m.hg);
      }
      i = j;
    }
  }
  return out;
}

// ---------- expected goals implied by the odds ----------
const fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];
const pois = (l: number, k: number) => Math.exp(-l) * Math.pow(l, k) / fact[k];
function hdiff(lh: number, la: number): number { // P(home win) - P(away win)
  let w = 0, l = 0; for (let a = 0; a <= 12; a++) { const pa = pois(lh, a); for (let b = 0; b <= 12; b++) { const pb = pois(la, b); if (a > b) w += pa * pb; else if (a < b) l += pa * pb; } } return w - l;
}
export interface Exp { eh: number; ea: number; eT: number; eGD: number }
export function expGoals(m: Match): Exp | null {
  if (!m.x12 || !m.ou) return null;
  const px = powerDevig([m.x12.h, m.x12.d, m.x12.a]); const po = powerDevig([m.ou.o, m.ou.u])[0];
  let lo = 0.5, hi = 8; // total goals mean T with P(N>=3) = po
  for (let i = 0; i < 50; i++) { const T = (lo + hi) / 2; const p = 1 - Math.exp(-T) * (1 + T + (T * T) / 2); if (p < po) lo = T; else hi = T; }
  const T = (lo + hi) / 2; const target = px[0] - px[2];
  let a = 0.02, b = 0.98;
  for (let i = 0; i < 40; i++) { const s = (a + b) / 2; if (hdiff(T * s, T * (1 - s)) < target) a = s; else b = s; }
  const s = (a + b) / 2; return { eh: T * s, ea: T * (1 - s), eT: T, eGD: T * (2 * s - 1) };
}
