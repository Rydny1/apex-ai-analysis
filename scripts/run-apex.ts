// Command-line entry for one APEX run (also what GitHub Actions runs).
//
//   npx tsx scripts/run-apex.ts --dry
//
// --fixtures   REPLAY saved responses from tests/fixtures/: no paid call, no save, no email
// --dry        real data and real AI calls (PAID), prints the table, saves to Supabase, sends no email
// --trigger=cron|manual   (default manual) picks the window rule
// --days=N     override the window length
// --today      only matches that kick off before the end of today (Riga time)
// --limit=N    only the first N fixtures by kickoff (cheap test run)
// --league=PL,PD   only these competition codes
// --no-save    do not write to Supabase
// --no-news / --no-ai   skip a paid stage
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';

// Next.js marks server files with `import 'server-only'`, which throws outside a
// server bundle. This is a plain Node script, so make that import a no-op here.
const originalLoad = (Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown })._load;
(Module as unknown as { _load: typeof originalLoad })._load = function (request: string, ...rest: unknown[]) {
  if (request === 'server-only') return {};
  return originalLoad.call(this, request, ...rest);
};

// Load .env.local for local runs (GitHub Actions passes real env vars instead).
// Values are trimmed: a stray space once turned a valid odds key into a 401.
function loadEnvFile(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match || line.trim().startsWith('#')) continue;
    const value = match[2].trim().replace(/^"(.*)"$/, '$1');
    // .env.local wins over the shell: a stale ANTHROPIC_API_KEY in the shell once beat the valid one here
    if (value !== '') process.env[match[1]] = value;
  }
}
loadEnvFile(path.resolve(process.cwd(), '.env.local'));

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
function value(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

// last "[ nn%] stage" line the run logged, so a failure email can say where it stopped
let lastStage = 'start';

async function main() {
  const { runApex } = await import('../src/lib/engine/v6/run');
  const { enableReplay } = await import('../src/lib/engine/replay');
  // --fixtures: replay saved responses, spend nothing (CLAUDE.md rule 8). Saves nothing, emails nothing.
  const replay = flag('fixtures') ? enableReplay() : null;
  const { formatReport } = await import('../src/lib/engine/v6/report');
  const { renderRunEmail, sendEmail } = await import('../src/lib/engine/v6/email');
  const { parseStage } = await import('../src/lib/engine/stage');

  const trigger = value('trigger') === 'cron' ? 'cron' : 'manual';
  const days = value('days') ? Number(value('days')) : undefined;
  const limit = value('limit') ? Number(value('limit')) : undefined;
  const leagues = value('league')?.split(',').map((s) => s.trim().toUpperCase());
  const manualRunId = value('manual-run-id') || process.env.MANUAL_RUN_ID || '';

  const report = await runApex({
    trigger,
    days,
    limit,
    leagues,
    save: replay ? flag('save') : !flag('no-save'),
    now: replay ? new Date(replay.capturedAt) : undefined,
    today: flag('today'),
    news: !flag('no-news'),
    ai: !flag('no-ai'),
    log: (m) => {
      const stage = parseStage(m);
      if (stage) lastStage = stage;
      console.log(m);
    },
  });
  console.log(formatReport(report));

  // tie a button-started run to its manual_runs row, so the app can show its progress
  if (manualRunId && report.runId) {
    const { createAdminClient } = await import('../src/lib/supabase/admin');
    const { error } = await createAdminClient().from('manual_runs').update({ run_id: report.runId, status: 'done' }).eq('id', manualRunId);
    if (error) console.log(`could not link manual run: ${error.message}`);
  }

  if (replay || flag('dry') || flag('no-email')) {
    console.log('Email skipped (--dry / --no-email).');
  } else {
    const { getBankroll } = await import('../src/lib/settings');
    const sent = await sendEmail(renderRunEmail(report, { appUrl: process.env.APP_URL, bankroll: await getBankroll() }));
    console.log(sent.ok ? `Email sent (${sent.id}).` : `Email NOT sent: ${sent.error}`);
    // the run itself is saved, but a run whose email never arrived must not look green in GitHub
    if (!sent.ok) process.exitCode = 1;
  }
}

main().catch(async (error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('APEX run failed:', message);
  if (!flag('dry') && !flag('no-email')) {
    try {
      const { renderFailureEmail, sendEmail } = await import('../src/lib/engine/v6/email');
      const sent = await sendEmail(renderFailureEmail(lastStage, message));
      console.error(sent.ok ? 'Failure email sent.' : `Failure email NOT sent: ${sent.error}`);
    } catch (e) {
      console.error('Failure email crashed:', e instanceof Error ? e.message : e);
    }
  }
  process.exit(1);
});
