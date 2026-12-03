// Chart drawing for docs/BACKTEST_REPORT.md. Plain SVG strings turned into PNG with `sharp` (already a
// dependency of the app), so no new package is added. Palette = the app's green/white tokens.
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BG = '#1b2b23';
const PANEL = '#243a30';
const INK = '#f4f8f2';
const MUTE = '#aebfb3';
const GRID = '#35503f';
export const SERIES_COLORS = ['#5fd790', '#c4ff4a', '#f0cf80', '#f5a99d', '#8ec5ff', '#d6b3ff'];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const W = 1100;
const H = 700;
const M = { l: 80, r: 40, t: 70, b: 150 };

function frame(title: string, subtitle: string, body: string, legend: { name: string; color: string }[]): string {
  const leg = legend
    .map((l, i) => `<g transform="translate(${M.l + (i % 2) * 500}, ${H - 78 + Math.floor(i / 2) * 22})"><rect width="14" height="14" fill="${l.color}" rx="3"/><text x="22" y="12" fill="${MUTE}" font-size="14" font-family="Inter,Arial,sans-serif">${esc(l.name)}</text></g>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${BG}"/><rect x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${H - M.t - M.b}" fill="${PANEL}" rx="6"/>
<text x="${M.l}" y="34" fill="${INK}" font-size="22" font-family="Georgia,serif">${esc(title)}</text><text x="${M.l}" y="56" fill="${MUTE}" font-size="14" font-family="Inter,Arial,sans-serif">${esc(subtitle)}</text>${body}${leg}</svg>`;
}

const px = (v: number, lo: number, hi: number, a: number, b: number) => a + ((v - lo) / (hi - lo || 1)) * (b - a);

function niceTicks(lo: number, hi: number, n = 6): number[] {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

export interface LineSeries {
  name: string;
  color: string;
  points: { x: number; y: number }[];
  dashed?: boolean;
}

export function lineChart(title: string, subtitle: string, series: LineSeries[], xLabel: string, yLabel: string, baseline?: number): string {
  const xs = series.flatMap((s) => s.points.map((p) => p.x));
  const ys = series.flatMap((s) => s.points.map((p) => p.y)).concat(baseline !== undefined ? [baseline] : []);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const padY = (y1 - y0) * 0.08 || 1;
  const ylo = y0 - padY;
  const yhi = y1 + padY;
  const X = (v: number) => px(v, x0, x1, M.l + 10, W - M.r - 10);
  const Y = (v: number) => px(v, ylo, yhi, H - M.b - 10, M.t + 10);
  let body = '';
  for (const t of niceTicks(ylo, yhi)) body += `<line x1="${M.l}" x2="${W - M.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${GRID}"/><text x="${M.l - 10}" y="${Y(t) + 4}" fill="${MUTE}" font-size="12" text-anchor="end" font-family="Inter,Arial,sans-serif">${t}</text>`;
  for (const t of niceTicks(x0, x1, 8)) body += `<text x="${X(t)}" y="${H - M.b + 20}" fill="${MUTE}" font-size="12" text-anchor="middle" font-family="Inter,Arial,sans-serif">${t}</text>`;
  if (baseline !== undefined) body += `<line x1="${M.l}" x2="${W - M.r}" y1="${Y(baseline)}" y2="${Y(baseline)}" stroke="${MUTE}" stroke-dasharray="5 5"/>`;
  for (const s of series) {
    const d = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
    body += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.4" ${s.dashed ? 'stroke-dasharray="7 5"' : ''}/>`;
  }
  body += `<text x="${(M.l + W - M.r) / 2}" y="${H - M.b + 44}" fill="${MUTE}" font-size="13" text-anchor="middle" font-family="Inter,Arial,sans-serif">${esc(xLabel)}</text>`;
  body += `<text transform="translate(22, ${(M.t + H - M.b) / 2}) rotate(-90)" fill="${MUTE}" font-size="13" text-anchor="middle" font-family="Inter,Arial,sans-serif">${esc(yLabel)}</text>`;
  return frame(title, subtitle, body, series.map((s) => ({ name: s.name, color: s.color })));
}

export interface ScatterSeries {
  name: string;
  color: string;
  points: { x: number; y: number; n: number }[];
}

/** Predicted (x) against real (y), both in %, with the perfect diagonal and the 3-point tolerance band. */
export function calibrationChart(title: string, subtitle: string, series: ScatterSeries[]): string {
  const lo = 40;
  const hi = 100;
  const X = (v: number) => px(v, lo, hi, M.l + 10, W - M.r - 10);
  const Y = (v: number) => px(v, lo, hi, H - M.b - 10, M.t + 10);
  let body = '';
  for (const t of [40, 50, 60, 70, 80, 90, 100]) {
    body += `<line x1="${M.l}" x2="${W - M.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${GRID}"/><text x="${M.l - 10}" y="${Y(t) + 4}" fill="${MUTE}" font-size="12" text-anchor="end" font-family="Inter,Arial,sans-serif">${t}%</text>`;
    body += `<text x="${X(t)}" y="${H - M.b + 20}" fill="${MUTE}" font-size="12" text-anchor="middle" font-family="Inter,Arial,sans-serif">${t}%</text>`;
  }
  body += `<polygon points="${X(lo)},${Y(lo + 3)} ${X(hi - 3)},${Y(hi)} ${X(hi)},${Y(hi)} ${X(hi)},${Y(hi - 3)} ${X(lo + 3)},${Y(lo)} ${X(lo)},${Y(lo)}" fill="#5fd790" opacity="0.12"/>`;
  body += `<line x1="${X(lo)}" y1="${Y(lo)}" x2="${X(hi)}" y2="${Y(hi)}" stroke="${MUTE}" stroke-dasharray="5 5"/>`;
  for (const s of series) {
    for (const p of s.points) {
      const r = Math.max(4, Math.min(14, 3 + Math.sqrt(p.n) / 3));
      body += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${r}" fill="${s.color}" opacity="0.85"><title>${esc(s.name)}: said ${p.x.toFixed(1)}%, happened ${p.y.toFixed(1)}%, ${p.n} bets</title></circle>`;
    }
  }
  body += `<text x="${(M.l + W - M.r) / 2}" y="${H - M.b + 44}" fill="${MUTE}" font-size="13" text-anchor="middle" font-family="Inter,Arial,sans-serif">What the system said would happen</text>`;
  body += `<text transform="translate(22, ${(M.t + H - M.b) / 2}) rotate(-90)" fill="${MUTE}" font-size="13" text-anchor="middle" font-family="Inter,Arial,sans-serif">What really happened</text>`;
  return frame(title, subtitle, body, series.map((s) => ({ name: s.name, color: s.color })));
}

export interface BarGroup {
  label: string;
  values: { name: string; color: string; value: number | null; n: number }[];
}

export function barChart(title: string, subtitle: string, groups: BarGroup[], yLabel: string): string {
  const all = groups.flatMap((g) => g.values.map((v) => v.value ?? 0)).concat([0]);
  const y0 = Math.min(...all);
  const y1 = Math.max(...all);
  const pad = (y1 - y0) * 0.12 || 1;
  const ylo = y0 - pad;
  const yhi = y1 + pad;
  const Y = (v: number) => px(v, ylo, yhi, H - M.b - 10, M.t + 10);
  let body = '';
  for (const t of niceTicks(ylo, yhi)) body += `<line x1="${M.l}" x2="${W - M.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${GRID}"/><text x="${M.l - 10}" y="${Y(t) + 4}" fill="${MUTE}" font-size="12" text-anchor="end" font-family="Inter,Arial,sans-serif">${t}%</text>`;
  body += `<line x1="${M.l}" x2="${W - M.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="${MUTE}"/>`;
  const gw = (W - M.l - M.r) / Math.max(1, groups.length);
  groups.forEach((g, gi) => {
    const bw = Math.min(46, (gw * 0.8) / Math.max(1, g.values.length));
    const start = M.l + gi * gw + (gw - bw * g.values.length) / 2;
    g.values.forEach((v, vi) => {
      const val = v.value ?? 0;
      const x = start + vi * bw;
      const top = Math.min(Y(val), Y(0));
      body += `<rect x="${x + 2}" y="${top}" width="${bw - 4}" height="${Math.max(1, Math.abs(Y(val) - Y(0)))}" fill="${v.color}" rx="2"><title>${esc(v.name)}: ${v.value === null ? 'no bets' : val.toFixed(1) + '%'} (${v.n} bets)</title></rect>`;
      if (v.n > 0) body += `<text x="${x + bw / 2}" y="${val >= 0 ? top - 5 : top + Math.abs(Y(val) - Y(0)) + 14}" fill="${MUTE}" font-size="11" text-anchor="middle" font-family="Inter,Arial,sans-serif">${v.value === null ? '' : val.toFixed(1)}</text>`;
    });
    body += `<text x="${M.l + gi * gw + gw / 2}" y="${H - M.b + 20}" fill="${INK}" font-size="13" text-anchor="middle" font-family="Inter,Arial,sans-serif">${esc(g.label)}</text>`;
  });
  body += `<text transform="translate(22, ${(M.t + H - M.b) / 2}) rotate(-90)" fill="${MUTE}" font-size="13" text-anchor="middle" font-family="Inter,Arial,sans-serif">${esc(yLabel)}</text>`;
  const legend = groups[0]?.values.map((v) => ({ name: v.name, color: v.color })) ?? [];
  return frame(title, subtitle, body, legend);
}

export async function savePng(svg: string, file: string): Promise<void> {
  mkdirSync(path.dirname(file), { recursive: true });
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  writeFileSync(file, png);
}
