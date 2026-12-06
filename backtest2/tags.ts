// Tag tests, exactly as pre-registered in backtest2/TAGS.md (hash printed so a later edit is visible).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Match, Line, Era, linesOf, loadAll, pct, f2 } from './lib';
import { buildFeatures, expGoals, Feat, TeamSt } from './features';
import { save } from './engine';

export type TagName = 'title_race' | 'europe_race' | 'relegation_fight' | 'nothing_to_play_for' | 'six_pointer' | 'final_matchday' | 'short_rest' | 'three_in_seven' | 'long_break' | 'derby' | 'promoted_first8' | 'losing_streak_3' | 'winning_streak_5' | 'strong_home_fav';
interface TagDef { name: TagName; kind: 'team' | 'match'; dir: '+' | '-'; metric: 'GD' | 'TG'; top?: boolean }
// dir: for team tags '+' = team does better than odds (GD), '-' worse. For match tags (TG): '+' more goals, '-' fewer.
export const TAGS: TagDef[] = [
  { name: 'title_race', kind: 'team', dir: '+', metric: 'GD' },
  { name: 'europe_race', kind: 'team', dir: '+', metric: 'GD', top: true },
  { name: 'relegation_fight', kind: 'team', dir: '+', metric: 'GD' },
  { name: 'nothing_to_play_for', kind: 'team', dir: '-', metric: 'GD' },
  { name: 'six_pointer', kind: 'match', dir: '-', metric: 'TG' },
  { name: 'final_matchday', kind: 'match', dir: '+', metric: 'TG' },
  { name: 'short_rest', kind: 'team', dir: '-', metric: 'GD' },
  { name: 'three_in_seven', kind: 'team', dir: '-', metric: 'GD' },
  { name: 'long_break', kind: 'team', dir: '-', metric: 'GD' },
  { name: 'derby', kind: 'match', dir: '-', metric: 'TG' },
  { name: 'promoted_first8', kind: 'team', dir: '-', metric: 'GD', top: true },
  { name: 'losing_streak_3', kind: 'team', dir: '+', metric: 'GD' },
  { name: 'winning_streak_5', kind: 'team', dir: '-', metric: 'GD' },
  { name: 'strong_home_fav', kind: 'match', dir: '+', metric: 'GD' }, // home GD residual > 0 (own bet = home AH)
];

const DERBIES: Record<string, string[]> = {
  E0: ['Man United|Man City', 'Man United|Liverpool', 'Liverpool|Everton', 'Arsenal|Tottenham', 'Chelsea|Tottenham', 'Arsenal|Chelsea', 'Newcastle|Sunderland', 'West Ham|Tottenham', 'Crystal Palace|Brighton', 'Aston Villa|Birmingham', 'Chelsea|Fulham'],
  E1: ['Sheffield United|Sheffield Weds', "Derby|Nott'm Forest", 'Cardiff|Swansea', 'Norwich|Ipswich', 'Wolves|West Brom', 'Middlesbrough|Sunderland', 'Preston|Blackburn', 'Millwall|West Ham', 'Bristol City|Cardiff', 'Aston Villa|Birmingham', 'Newcastle|Sunderland', 'Crystal Palace|Brighton'],
  SP1: ['Real Madrid|Barcelona', 'Real Madrid|Ath Madrid', 'Sevilla|Betis', 'Barcelona|Espanol', 'Ath Bilbao|Sociedad', 'Valencia|Levante', 'Valencia|Villarreal', 'Celta|La Coruna', 'Ath Madrid|Barcelona', 'Getafe|Vallecano', 'Betis|Malaga'],
  I1: ['Inter|Milan', 'Roma|Lazio', 'Juventus|Torino', 'Juventus|Inter', 'Genoa|Sampdoria', 'Verona|Chievo', 'Juventus|Milan', 'Napoli|Roma', 'Fiorentina|Juventus'],
  D1: ['Dortmund|Schalke 04', 'Bayern Munich|Dortmund', 'Hamburg|Werder Bremen', "FC Koln|M'gladbach", 'Hertha|Union Berlin', 'Ein Frankfurt|Mainz', 'Bayern Munich|Schalke 04', 'Stuttgart|Hoffenheim', 'Nurnberg|Greuther Furth'],
  F1: ['Paris SG|Marseille', 'Lyon|St Etienne', 'Nice|Monaco', 'Lille|Lens', 'Nantes|Rennes', 'Marseille|Lyon', 'Bordeaux|Toulouse', 'Marseille|Nice'],
  N1: ['Ajax|Feyenoord', 'Ajax|PSV Eindhoven', 'PSV Eindhoven|Feyenoord', 'Ajax|Utrecht', 'Twente|Heracles', 'Groningen|Heerenveen', 'Vitesse|Nijmegen', 'Feyenoord|Den Haag'],
  P1: ['Benfica|Sp Lisbon', 'Benfica|Porto', 'Porto|Sp Lisbon', 'Sp Braga|Guimaraes', 'Boavista|Porto', 'Belenenses|Benfica', 'Belenenses|Sp Lisbon'],
  D2: ['Hamburg|St Pauli', 'Hannover|Braunschweig', 'Hertha|Union Berlin'], I2: ['Genoa|Sampdoria', 'Verona|Chievo'],
  SC0: ['Celtic|Rangers', 'Hearts|Hibernian', 'Aberdeen|Dundee United', 'Dundee|Dundee United'], F2: ['Lens|Lille'],
};
const derbySet = new Set<string>();
for (const [lg, ps] of Object.entries(DERBIES)) for (const p of ps) { const [a, b] = p.split('|'); derbySet.add(`${lg}|${a}|${b}`); derbySet.add(`${lg}|${b}|${a}`); }
export const isDerby = (m: Match) => derbySet.has(`${m.league}|${m.home}|${m.away}`);

// ----- tag membership -----
export function teamTags(t: TeamSt, opp: TeamSt, tableOk: boolean, top: boolean): Partial<Record<TagName, boolean>> {
  const r: Partial<Record<TagName, boolean>> = {};
  if (tableOk && t.g > 0) {
    const lead = t.rank === 1 ? t.pts - t.secondPts : t.leaderPts - t.pts;
    r.title_race = t.rank <= 2 && lead <= 6 && t.left <= 10;
    r.europe_race = top && t.rank >= 3 && t.rank <= 8 && Math.abs(t.pts - t.p4) <= 6 && t.left <= 10;
    r.relegation_fight = t.rank >= t.n - 4 && t.left <= 10;
    r.nothing_to_play_for = t.left <= 8 && t.p7 - t.pts >= 7 && t.pts - t.pRel >= 7;
  }
  if (t.rest !== null && opp.rest !== null) r.short_rest = t.rest >= 1 && t.rest <= 3 && opp.rest >= 6;
  r.three_in_seven = t.played2in6;
  r.long_break = t.rest !== null && t.rest >= 12;
  r.promoted_first8 = top && t.promoted === true && t.g <= 7;
  r.losing_streak_3 = t.lost3;
  r.winning_streak_5 = t.won5;
  return r;
}
export function matchTags(m: Match, f: Feat): Partial<Record<TagName, boolean>> {
  const r: Partial<Record<TagName, boolean>> = {};
  if (f.tableOk) {
    const fh = teamTags(f.h, f.a, true, true).relegation_fight, fa = teamTags(f.a, f.h, true, true).relegation_fight;
    r.six_pointer = !!fh && !!fa && Math.abs(f.h.pts - f.a.pts) <= 3;
    r.final_matchday = f.h.left === 1 && f.a.left === 1 && f.h.g > 0;
  }
  r.derby = isDerby(m);
  r.strong_home_fav = !!m.x12 && m.x12.h <= 1.5;
  return r;
}

// ----- rows: one per team-perspective or per match -----
interface Row { mid: string; tag: TagName; era: Era; league: string; group: string; venue: 'h' | 'a' | 'm'; tagged: boolean; resid: number; bet: number | null; betWin: number | null; season: string }
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const vr = (x: number[]) => { const m = mean(x); return x.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, x.length - 1); };

export function tagRows(matches: Match[], feats: Map<string, Feat>): Row[] {
  const rows: Row[] = [];
  for (const m of matches) {
    const f = feats.get(m.id)!; const ex = expGoals(m); if (!f || !ex) continue;
    const ls = linesOf(m); const get = (mk: string) => ls.find((l) => l.mkt === mk);
    const ah = get('AH'), aa = get('AA'), ov = get('O'), un = get('U');
    const gdH = m.hg - m.ag - ex.eGD, tg = m.hg + m.ag - ex.eT;
    const top = m.group === 'top';
    const th = teamTags(f.h, f.a, f.tableOk, top), ta = teamTags(f.a, f.h, f.tableOk, top), tm = matchTags(m, f);
    for (const d of TAGS) {
      if (d.top && !top) continue;
      if (d.kind === 'team') {
        for (const v of ['h', 'a'] as const) {
          const tags = v === 'h' ? th : ta; const tg_ = tags[d.name];
          if (tg_ === undefined) continue;
          if (d.name === 'short_rest' && (f.h.rest === null || f.a.rest === null)) continue;
          const resid = v === 'h' ? gdH : -gdH;
          // own bet: AH of the tagged team (dir '+') or of its opponent (dir '-')
          const mine = v === 'h' ? ah : aa, opp = v === 'h' ? aa : ah; const bl = d.dir === '+' ? mine : opp;
          rows.push({ mid: m.id, tag: d.name, era: m.era, league: m.league, group: m.group, venue: v, tagged: !!tg_, resid, bet: bl ? bl.profit : null, betWin: bl ? bl.win : null, season: m.season });
        }
      } else {
        const t = tm[d.name]; if (t === undefined) continue;
        if (d.metric === 'TG') { const bl = d.dir === '+' ? ov : un; rows.push({ mid: m.id, tag: d.name, era: m.era, league: m.league, group: m.group, venue: 'm', tagged: !!t, resid: tg, bet: bl ? bl.profit : null, betWin: bl ? bl.win : null, season: m.season }); }
        else { rows.push({ mid: m.id, tag: d.name, era: m.era, league: m.league, group: m.group, venue: 'h', tagged: !!t, resid: gdH, bet: ah ? ah.profit : null, betWin: ah ? ah.win : null, season: m.season }); }
      }
    }
  }
  return rows;
}

export interface TagResult { tag: string; era: string; nT: number; effect: number; effectZ: number; edge: number; edgeZ: number; nBet: number; hitT: number | null; roiT: number; roiC: number }
/** effect and edge of tagged vs untagged rows, controlled by (league, era, venue) cells. */
export function evalTag(rows: Row[], tag: TagName, era: string[], group: 'top' | 'lower'): TagResult {
  const rs0 = rows.filter((r) => r.tag === tag && era.includes(r.era) && r.group === group);
  // POST-REVIEW FIX: untagged control rows exclude the opponent row of any tagged match (it is the exact mirror of the tagged row)
  const taggedMatches = new Set(rs0.filter((r) => r.tagged).map((r) => r.mid));
  const rs = rs0.filter((r) => r.tagged || !taggedMatches.has(r.mid));
  const cell = (r: Row) => r.league + '|' + r.era + '|' + r.venue;
  const ctrl = new Map<string, { s: number; n: number; bs: number; bn: number }>();
  for (const r of rs) if (!r.tagged) { const c = ctrl.get(cell(r)) ?? { s: 0, n: 0, bs: 0, bn: 0 }; c.s += r.resid; c.n++; if (r.bet !== null) { c.bs += r.bet; c.bn++; } ctrl.set(cell(r), c); }
  const T = rs.filter((r) => r.tagged);
  const eff: number[] = [], edg: number[] = [];
  for (const r of T) {
    const c = ctrl.get(cell(r)); if (!c || !c.n) continue; eff.push(r.resid - c.s / c.n);
    if (r.bet !== null && c.bn) edg.push(r.bet - c.bs / c.bn);
  }
  const C = rs.filter((r) => !r.tagged); const cr = C.map((r) => r.resid); const cb = C.filter((r) => r.bet !== null).map((r) => r.bet as number);
  const tb = T.filter((r) => r.bet !== null); const tbv = tb.map((r) => r.bet as number);
  const effect = eff.length ? mean(eff) : NaN; const edge = edg.length ? mean(edg) : NaN;
  const effSe = Math.sqrt((eff.length ? vr(T.map((r) => r.resid)) / T.length : 0) + (cr.length ? vr(cr) / cr.length : 0));
  const edgSe = Math.sqrt((tbv.length ? vr(tbv) / tbv.length : 0) + (cb.length ? vr(cb) / cb.length : 0));
  const dec = tb.filter((r) => r.betWin !== null);
  return { tag, era: era.join('+'), nT: T.length, effect, effectZ: effect / effSe, edge, edgeZ: edge / edgSe, nBet: tb.length, hitT: dec.length ? dec.filter((r) => r.betWin === 1).length / dec.length : null, roiT: tbv.length ? mean(tbv) : NaN, roiC: cb.length ? mean(cb) : NaN };
}

export function judge(t: TagResult, v: TagResult, d: TagDef) {
  const sign = d.dir === '+' ? 1 : -1;
  const dirT = Math.sign(t.effect) === sign, dirV = Math.sign(v.effect) === sign;
  const sizeT = t.edge / 2 >= 0.02, sizeV = v.edge / 2 >= 0.02;
  const zT = t.edgeZ >= 2.0, zV = v.edgeZ >= 1.0;
  const pass = dirT && dirV && sizeT && sizeV && zT && zV;
  return { pass, dirT, dirV, sizeT, sizeV, zT, zV };
}

if (require.main === module) {
  const hash = createHash('sha256').update(readFileSync(path.join(__dirname, 'TAGS.md'))).digest('hex').slice(0, 12);
  console.log('TAGS.md hash', hash);
  const matches = loadAll(); const feats = buildFeatures(matches); const rows = tagRows(matches, feats);
  const out: Record<string, unknown>[] = [];
  for (const group of ['top', 'lower'] as const) {
    console.log(`\n===== ${group.toUpperCase()} group =====`);
    console.log('tag'.padEnd(20), 'era'.padEnd(6), 'tagged'.padStart(6), 'effect(resid)'.padStart(14), 'z'.padStart(5), 'edge ROI'.padStart(9), 'z'.padStart(5), 'hit'.padStart(7), 'ROI tag'.padStart(8), 'ROI ctrl'.padStart(8));
    for (const d of TAGS) {
      if (d.top && group === 'lower') continue;
      const res: Record<string, TagResult> = {};
      for (const [era, eras] of [['tune', ['tune']], ['valid', ['valid']], ['seen', ['seen']]] as [string, Era[]][]) {
        const r = evalTag(rows, d.name, eras, group); res[era] = r;
        console.log(d.name.padEnd(20), era.padEnd(6), String(r.nT).padStart(6), f2(r.effect, 3).padStart(14), f2(r.effectZ, 1).padStart(5), pct(r.edge).padStart(9), f2(r.edgeZ, 1).padStart(5), (r.hitT === null ? 'n/a' : pct(r.hitT)).padStart(7), pct(r.roiT).padStart(8), pct(r.roiC).padStart(8));
      }
      const j = judge(res.tune, res.valid, d);
      console.log(`   -> ${group === 'top' ? (j.pass ? 'PASS' : 'FAIL') : 'info only'}  dir tune/valid ${j.dirT}/${j.dirV}  size ${j.sizeT}/${j.sizeV}  z ${j.zT}/${j.zV}`);
      out.push({ group, tag: d.name, dir: d.dir, metric: d.metric, tune: res.tune, valid: res.valid, seen: res.seen, ...j });
    }
  }
  save('tags.json', { tagsHash: hash, results: out });
}
