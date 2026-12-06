import { loadAll, linesOf } from './lib';
const ms = loadAll();
const by: Record<string, { n: number; x12: number; ou: number; ah: number; c12: number }> = {};
for (const m of ms) { const k = m.league + ' ' + (m.era); const r = (by[k] ??= { n: 0, x12: 0, ou: 0, ah: 0, c12: 0 }); r.n++; if (m.x12) r.x12++; if (m.ou) r.ou++; if (m.ah) r.ah++; if (m.c12) r.c12++; }
console.log('matches', ms.length);
for (const k of Object.keys(by).sort()) console.log(k.padEnd(10), JSON.stringify(by[k]));
const seasons = new Set(ms.map((m) => m.season)); console.log([...seasons]);
