// Run email (spec section 6). Plain HTML, inline styles, no images, readable on a phone.
// The render functions are pure so they can be unit tested; sendEmail is the only side effect.
import type { LadderLine } from './apex-types';
import { rigaTime } from './evidence';
import type { MatchReport, RunReport } from './run';

// Same tokens as the app (globals.css, phase 4 palette). Hex, because email clients have no CSS variables.
const C = { canvas: '#1b2b23', panel: '#243a30', line: '#35503f', ink: '#f4f8f2', mute: '#aebfb3', accent: '#5fd790', neon: '#c4ff4a', loss: '#f5a99d', warn: '#f0cf80' };
const FONT = "Inter,-apple-system,'Segoe UI',Arial,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,Consolas,monospace";

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const pct = (p: number | null) => (p === null ? '-' : `${(p * 100).toFixed(1)}%`);

export function chosenLine(m: MatchReport): LadderLine | null {
  return m.pickedLine ?? m.best;
}

const unitLabel = (stake: number): string => `${stake % 1 === 0 ? stake : stake.toFixed(1)} unit${stake === 1 ? '' : 's'}`;

function riga(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short' }).format(date).replace(',', '');
}

export function betsOf(report: RunReport): MatchReport[] {
  return report.matches
    .filter((m) => m.verdict?.verdict === 'BET' && chosenLine(m))
    .sort((a, b) => chosenLine(b)!.pFinal - chosenLine(a)!.pFinal);
}

export function subjectFor(report: RunReport, now = new Date()): string {
  const bets = betsOf(report);
  const t1 = bets.filter((m) => chosenLine(m)!.tier === 'T1').length;
  return `APEX - ${riga(now)} - ${bets.length} BET${bets.length === 1 ? '' : 's'}${bets.length > 0 ? ` (${t1} T1)` : ''}`;
}

function labelsOf(m: MatchReport): string[] {
  const l = chosenLine(m);
  return [...new Set([...m.labels, ...(l?.labels ?? [])])];
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function renderRunEmail(report: RunReport, opts: { appUrl?: string | null; now?: Date } = {}): RenderedEmail {
  const bets = betsOf(report);
  const skips = report.matches.filter((m) => m.verdict?.verdict === 'SKIP');
  const subject = subjectFor(report, opts.now);
  const link = opts.appUrl && report.runId ? `${opts.appUrl.replace(/\/$/, '')}/results/${report.runId}` : null;
  const c = report.counts;

  const betRows = bets
    .map((m) => {
      const l = chosenLine(m)!;
      const v = m.verdict!;
      const labels = labelsOf(m);
      const tags = [...m.trapTagsFound, ...(m.isEdge ? ['EDGE'] : [])];
      return `<tr><td style="padding:14px 16px;border-top:1px solid ${C.line}">
<div style="font:600 16px ${FONT};color:${C.ink}">${esc(m.fixture.home.name)} v ${esc(m.fixture.away.name)}</div>
<div style="font:13px ${FONT};color:${C.mute};margin-top:2px">${esc(rigaTime(m.fixture.kickoff))} Riga - ${esc(m.fixture.leagueCode)}</div>
<div style="font:600 18px ${FONT};color:${C.accent};margin-top:10px">${esc(l.label)}</div>
<div style="font:14px ${MONO};color:${C.ink};margin-top:6px">market ${pct(l.pBookie)} | model ${pct(l.pApex)} | final ${pct(l.pFinal)}</div>
<div style="font:14px ${MONO};color:${C.ink};margin-top:2px">odds ${l.odds ? l.odds.toFixed(2) : 'check odds'} | ${m.votes ?? 0} vote${(m.votes ?? 0) === 1 ? '' : 's'} | stake <b style="color:${C.accent}">${esc(unitLabel(v.stake))}</b></div>
<div style="font:14px ${FONT};color:${C.ink};margin-top:8px">${esc(v.reasons[0] ?? '')}</div>
${tags.length ? `<div style="font:12px ${FONT};color:${C.mute};margin-top:6px">${tags.map(esc).join(' - ')}</div>` : ''}
${labels.length ? `<div style="font:12px ${FONT};color:${C.warn};margin-top:6px">${labels.map(esc).join(' - ')}</div>` : ''}
</td></tr>`;
    })
    .join('');

  const skipRows = skips
    .map((m) => `<div style="font:13px ${FONT};color:${C.mute};padding:4px 0">${esc(m.fixture.home.name)} v ${esc(m.fixture.away.name)} - ${esc(m.verdict?.skipReason ?? m.verdict?.caseAgainst ?? 'no edge')}</div>`)
    .join('');

  const notes = report.notes.map((n) => `<li style="margin:4px 0">${esc(n)}</li>`).join('');

  const html = `<!doctype html><html><body style="margin:0;background:${C.canvas}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.canvas}"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:${C.panel};border:1px solid ${C.line}">
<tr><td style="padding:20px 16px">
<div style="font:600 12px ${FONT};letter-spacing:.12em;color:${C.accent}">APEX</div>
<div style="font:600 24px ${FONT};color:${C.ink};margin-top:4px">${bets.length} BET${bets.length === 1 ? '' : 's'}, ${skips.length} SKIP</div>
<div style="font:13px ${FONT};color:${C.mute};margin-top:4px">${c.fixtures} fixtures scanned, ${c.withOdds} with odds, ${c.withResearch} with research</div>
${link ? `<div style="margin-top:14px"><a href="${esc(link)}" style="font:600 14px ${FONT};color:#12201a;background:${C.accent};padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">Open the full run</a></div>` : ''}
</td></tr>
${betRows || `<tr><td style="padding:16px;border-top:1px solid ${C.line};font:14px ${FONT};color:${C.mute}">No BET this run. Nothing cleared the bar, which is a valid result.</td></tr>`}
${skipRows ? `<tr><td style="padding:16px;border-top:1px solid ${C.line}"><div style="font:600 12px ${FONT};letter-spacing:.1em;color:${C.mute};margin-bottom:6px">SKIPPED</div>${skipRows}</td></tr>` : ''}
${notes ? `<tr><td style="padding:16px;border-top:1px solid ${C.line}"><div style="font:600 12px ${FONT};letter-spacing:.1em;color:${C.warn};margin-bottom:6px">WHAT WAS MISSING</div><ul style="margin:0;padding-left:18px;font:13px ${FONT};color:${C.mute}">${notes}</ul></td></tr>` : ''}
<tr><td style="padding:14px 16px;border-top:1px solid ${C.line};font:12px ${FONT};color:${C.mute}">Cost estimate: Claude $${report.costs.claude.toFixed(2)}, Gemini $${report.costs.gemini.toFixed(2)}. Odds credits left: ${report.oddsCreditsLeft ?? 'unknown'}. Probabilities are model estimates, not guarantees.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    subject,
    '',
    ...bets.map((m) => {
      const l = chosenLine(m)!;
      const tags = [...m.trapTagsFound, ...(m.isEdge ? ['EDGE'] : [])];
      return `${m.fixture.home.name} v ${m.fixture.away.name} (${rigaTime(m.fixture.kickoff)})\n  ${l.label} | market ${pct(l.pBookie)} | odds ${l.odds ? l.odds.toFixed(2) : 'check odds'} | ${m.votes ?? 0} votes | stake ${unitLabel(m.verdict!.stake)}${tags.length ? ` | ${tags.join(', ')}` : ''}\n  ${m.verdict!.reasons[0] ?? ''}`;
    }),
    '',
    skips.length ? `Skipped: ${skips.map((m) => `${m.fixture.home.name} v ${m.fixture.away.name}`).join('; ')}` : '',
    link ?? '',
  ]
    .filter((s, i, a) => s !== '' || (a[i - 1] ?? '') !== '')
    .join('\n');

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

export interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

// Resend REST call. Until a domain is verified in Resend, onboarding@resend.dev only
// delivers to the Resend account's own email address, so APEX_EMAIL_TO must be that address.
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
