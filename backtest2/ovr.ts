import { loadAll } from './lib';
const ms = loadAll(); const r: Record<string, number[]> = {};
for (const m of ms) if (m.group === 'top' && m.x12) (r[m.season] ??= []).push(1 / m.x12.h + 1 / m.x12.d + 1 / m.x12.a);
for (const k of Object.keys(r)) console.log(k, (r[k].reduce((a, b) => a + b, 0) / r[k].length).toFixed(4), r[k].length);
