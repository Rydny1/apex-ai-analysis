// Daily settlement of finished matches (GitHub Actions: .github/workflows/settle.yml).
//
//   npx tsx scripts/settle.ts [--max=N]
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


async function main() {
  const { settleFinishedLines } = await import('../src/lib/engine/settle-lines');
  const maxArg = process.argv.find((a) => a.startsWith('--max='));
  const report = await settleFinishedLines({ maxFixtures: maxArg ? Number(maxArg.slice(6)) : undefined, log: (m) => console.log(m) });
  console.log(JSON.stringify(report, null, 2));
  if (report.errors.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('Settlement failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
