// Run email (v6). Plain HTML, inline styles, no images, readable on a phone. Picks first, with the
// numbers that matter: chance, price, break-even. EDGE picks carry a stake. T1/T2 are information:
// "no edge, no stake". The render functions are pure so they can be unit tested.
import { DEFAULT_BANKROLL, stakeLabel } from '../../bankroll';
import type { V6Match, V6Report } from './run';
import { byRank } from './run';

const C = { canvas: '#1b2b23', panel: '#243a30', line: '#35503f', ink: '#f4f8f2', mute: '#aebfb3', accent: '#5fd790', neon: '#c4ff4a', loss: '#f5a99d', warn: '#f0cf80' };
const FONT = "Inter,-apple-system,'Segoe UI',Arial,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,Consolas,monospace";

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (p: number) => `${(p * 100).toFixed(1)}%`;
export const rigaTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const rigaDay = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(',', '');

export interface RenderedEmail { subject: string; html: string; text: string }

export function picksOf(report: V6Report): V6Match[] {
  return report.matches.filter((m) => m.pick).sort(byRank);
}

export function subjectFor(report: V6Report, now = new Date()): string {
  const c = report.counts;
  const edge = c.edge ? `${c.edge} EDGE, ` : '';
  return `APEX - ${rigaDay(now)} - ${edge}${c.t1} T1, ${c.t2} T2`;
}

export function renderRunEmail(report: V6Report, opts: { appUrl?: string | null; now?: Date; bankroll?: number } = {}): RenderedEmail {
  const bankroll = opts.bankroll ?? DEFAULT_BANKROLL;
  const picks = picksOf(report);
  const subject = subjectFor(report, opts.now);
  const link = opts.appUrl && report.runId ? `${opts.appUrl.replace(/\/$/, '')}/results/${report.runId}` : null;
  const c = report.counts;

  const rows = picks
    .map((m) => {
      const p = m.pick!;
      const l = p.line;
      const edge = p.kind === 'EDGE';
      const tag = edge ? `EDGE - stake ${esc(stakeLabel(p.stakePct, bankroll))}` : p.kind === 'INFO' ? 'information only - no stake' : `${l.tier} - no edge, no stake`;
      const flags = m.news?.flags.filter((f) => f.severity >= 2) ?? [];
      return `<tr><td style="padding:14px 16px;border-top:1px solid ${C.line}">
<div style="font:600 16px ${FONT};color:${C.ink}">${esc(m.fixture.home.name)} v ${esc(m.fixture.away.name)}</div>
<div style="font:13px ${FONT};color:${C.mute};margin-top:2px">${esc(rigaTime(m.fixture.kickoff))} Riga - ${esc(m.fixture.leagueName)}</div>
<div style="font:600 18px ${FONT};color:${edge ? C.neon : C.accent};margin-top:10px">${esc(l.label)}</div>
<div style="font:14px ${MONO};color:${C.ink};margin-top:6px">chance ${pct(l.p)} | odds ${l.avgOdds.toFixed(2)} | break-even ${pct(l.breakEven)}</div>
<div style="font:13px ${FONT};color:${edge ? C.accent : C.mute};margin-top:4px">${tag} - best price ${l.bestOdds.toFixed(2)} (${esc(l.bestBook)})</div>
${m.read ? `<div style="font:14px ${FONT};color:${C.ink};margin-top:8px">${esc(m.read.reasons[0] ?? '')}</div><div style="font:13px ${FONT};color:${C.mute};margin-top:4px">Against: ${esc(m.read.case_against)}</div>` : ''}
${flags.length ? `<div style="font:12px ${FONT};color:${C.warn};margin-top:6px">News: ${flags.map((f) => esc(f.text)).join(' | ')}</div>` : ''}
</td></tr>`;
    })
    .join('');
  const notes = report.notes.map((n) => `<li style="margin:4px 0">${esc(n)}</li>`).join('');

  const html = `<!doctype html><html><body style="margin:0;background:${C.canvas}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.canvas}"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:${C.panel};border:1px solid ${C.line}">
<tr><td style="padding:20px 16px">
<div style="font:600 12px ${FONT};letter-spacing:.12em;color:${C.accent}">APEX v6</div>
<div style="font:600 24px ${FONT};color:${C.ink};margin-top:4px">${c.edge} EDGE, ${c.t1} T1, ${c.t2} T2${c.info ? `, ${c.info} info` : ''}</div>
<div style="font:13px ${FONT};color:${C.mute};margin-top:4px">${c.fixtures} fixtures scanned, ${c.withOdds} with odds, ${c.newsChecked} with a news check. Only EDGE picks carry a stake.</div>
${link ? `<div style="margin-top:14px"><a href="${esc(link)}" style="font:600 14px ${FONT};color:#12201a;background:${C.accent};padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">Open the full run</a></div>` : ''}
</td></tr>
${rows || `<tr><td style="padding:16px;border-top:1px solid ${C.line};font:14px ${FONT};color:${C.mute}">Nothing to show this run. An empty list is a valid result.</td></tr>`}
${notes ? `<tr><td style="padding:16px;border-top:1px solid ${C.line}"><div style="font:600 12px ${FONT};letter-spacing:.1em;color:${C.warn};margin-bottom:6px">WHAT WAS MISSING</div><ul style="margin:0;padding-left:18px;font:13px ${FONT};color:${C.mute}">${notes}</ul></td></tr>` : ''}
<tr><td style="padding:14px 16px;border-top:1px solid ${C.line};font:12px ${FONT};color:${C.mute}">Claude cost estimate $${report.costUsd.toFixed(2)}. Odds credits left: ${report.oddsCreditsLeft ?? 'unknown'}. Estimates, not guarantees.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    subject,
    '',
    ...picks.map((m) => {
      const p = m.pick!;
      const l = p.line;
      return `${m.fixture.home.name} v ${m.fixture.away.name} (${rigaTime(m.fixture.kickoff)})\n  ${l.label} | chance ${pct(l.p)} | odds ${l.avgOdds.toFixed(2)} | break-even ${pct(l.breakEven)} | ${p.kind === 'EDGE' ? `EDGE stake ${stakeLabel(p.stakePct, bankroll)}` : 'no edge, no stake'}`;
    }),
    '',
    link ?? '',
  ].join('\n');
  return { subject, html, text };
}

export function renderFailureEmail(stage: string, error: string): RenderedEmail {
  const subject = 'APEX run failed';
  const html = `<!doctype html><html><body style="margin:0;background:${C.canvas};padding:16px">
<div style="max-width:640px;margin:0 auto;background:${C.panel};border:1px solid ${C.line};padding:20px 16px">
<div style="font:600 12px ${FONT};letter-spacing:.12em;color:${C.loss}">APEX RUN FAILED</div>
<div style="font:600 20px ${FONT};color:${C.ink};margin-top:6px">Stopped at: ${esc(stage)}</div>
<pre style="white-space:pre-wrap;font:13px ${MONO};color:${C.mute};margin-top:12px">${esc(error)}</pre>
</div></body></html>`;
  return { subject, html, text: `${subject}\nStopped at: ${stage}\n${error}` };
}

export interface SendResult { ok: boolean; id?: string; error?: string }

// Resend REST call. Until a domain is verified in Resend, onboarding@resend.dev only delivers to the
// Resend account's own address, so APEX_EMAIL_TO must be that address.
export async function sendEmail(email: RenderedEmail): Promise<SendResult> {
  const key = (process.env.RESEND_API_KEY ?? '').trim();
  const to = (process.env.APEX_EMAIL_TO ?? process.env.ADMIN_EMAIL ?? '').trim();
  if (!key) return { ok: false, error: 'RESEND_API_KEY is not set' };
  if (!to) return { ok: false, error: 'APEX_EMAIL_TO (or ADMIN_EMAIL) is not set' };
  const from = (process.env.APEX_EMAIL_FROM ?? 'APEX <onboarding@resend.dev>').trim();
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: to.split(',').map((s) => s.trim()), subject: email.subject, html: email.html, text: email.text }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { ok: false, error: `Resend ${res.status}: ${body.message ?? 'unknown error'}` };
    return { ok: true, id: body.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
