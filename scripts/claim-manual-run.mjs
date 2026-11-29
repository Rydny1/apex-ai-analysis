// Used by .github/workflows/manual-queue.yml every 5 minutes. Plain Node, no install step.
// Finds the oldest queued manual run request in Supabase and marks it started (an atomic
// claim: the update only matches a row that is still 'queued'). Writes the request id to the
// file named by GITHUB_OUTPUT so the next workflow step can start the run. Does nothing and
// succeeds when the queue is empty, which is the normal case.
import fs from 'node:fs';

async function main() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_KEY || '').trim();
  if (!url || !key) throw new Error('Supabase URL or service key is missing');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

  // a request older than 45 minutes is abandoned (the page stops showing it too)
  const since = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  const list = await fetch(`${url}/rest/v1/manual_runs?select=id&status=eq.queued&created_at=gte.${since}&order=created_at.asc&limit=1`, { headers });
  if (!list.ok) throw new Error(`queue read failed: ${list.status}`);
  const rows = await list.json();
  if (rows.length === 0) {
    console.log('queue empty');
    return;
  }

  const id = rows[0].id;
  const claim = await fetch(`${url}/rest/v1/manual_runs?id=eq.${id}&status=eq.queued`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=representation' },
    body: JSON.stringify({ status: 'started', claimed_at: new Date().toISOString() }),
  });
  const claimed = claim.ok ? await claim.json() : [];
  if (claimed.length === 0) {
    console.log('someone else claimed it');
    return;
  }
  console.log(`claimed manual run request ${id}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `id=${id}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
