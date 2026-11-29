// Command-line entry for one APEX run (also what GitHub Actions runs).
//
//   npx tsx scripts/run-apex.ts --dry
//
// --dry        real data and real AI calls, prints the table, saves to Supabase, sends no email
// --trigger=cron|manual   (default manual) picks the window rule
// --days=N     override the window length
// --limit=N    only the first N fixtures by kickoff (cheap test run)
// --league=PL,PD   only these competition codes
// --no-save    do not write to Supabase
// --no-research / --no-ai / --no-extra   skip a paid stage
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

async function main() {
  const { runApex } = await import('../src/lib/engine/run');
  const { formatReport } = await import('../src/lib/engine/report');

  const trigger = value('trigger') === 'cron' ? 'cron' : 'manual';
  const days = value('days') ? Number(value('days')) : undefined;
  const limit = value('limit') ? Number(value('limit')) : undefined;
  const leagues = value('league')?.split(',').map((s) => s.trim().toUpperCase());

  if (!flag('dry')) console.log('Note: email is not wired until phase 2, so this behaves like --dry.');

  const report = await runApex({
    trigger,
    days,
    limit,
    leagues,
    save: !flag('no-save'),
    research: !flag('no-research'),
    ai: !flag('no-ai'),
    extraMarkets: !flag('no-extra'),
    log: (m) => console.log(m),
  });
  console.log(formatReport(report));
}

main().catch((error) => {
  console.error('APEX run failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
