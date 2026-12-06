import { loadAll } from './lib';
const ms = loadAll(); const by: Record<string, Set<string>> = {};
for (const m of ms) { if (!['E0','E1','SP1','I1','D1','F1','N1','P1','SC0','D2','I2','SP2','F2'].includes(m.league)) continue; (by[m.league] ??= new Set()).add(m.home); }
for (const k of Object.keys(by)) console.log(k + ': ' + [...by[k]].sort().join('; '));
