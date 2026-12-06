// Runs when the GitHub job fails or is cancelled (the `if: failure() || cancelled()` step in apex-run.yml).
// A job killed by the 60 minute limit never reaches the script's own error handling, so this closes the
// run row it left behind (status 'running' blocks the Run button) and sends the failure email.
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
  const { createAdminClient } = await import('../src/lib/supabase/admin');
  const { renderFailureEmail, sendEmail } = await import('../src/lib/engine/v6/email');
  const db = createAdminClient();
  const reason = process.env.CLOSE_REASON || 'The GitHub job ended before the run finished (failed, cancelled or timed out).';
  const { data } = await db
    .from('runs')
    .update({ status: 'failed', completed_at: new Date().toISOString(), error: reason, progress_stage: 'Failed' })
    .eq('status', 'running')
    .eq('is_test', false)
    .select('id, progress_stage');
  console.log('closed ' + (data?.length ?? 0) + ' running run(s)');
  // the script's own handler already emails a failure it can see; this covers the ones it cannot
  const sent = await sendEmail(renderFailureEmail('job ended early', reason + ' Run ids: ' + ((data ?? []).map((r) => r.id).join(', ') || 'none open')));
  console.log(sent.ok ? 'Failure email sent.' : 'Failure email NOT sent: ' + sent.error);
}

main().catch((error) => {
  console.error('close-run failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
