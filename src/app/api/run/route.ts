// "Run now" - admin only.
//
// The engine does not run inside a web request: it is a Node script that GitHub Actions
// runs (scripts/run-apex.ts), with no serverless time limit. This route checks the
// manual_runs cap (2 per rolling 7 days), records the request, and dispatches the
// workflow with a fine-grained token (GITHUB_DISPATCH_TOKEN, Actions write on this repo only).
//
// GET returns the quota, the next scheduled runs and the live run (if any), for the Run page.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole } from '@/lib/auth-role';
import { config } from '@/lib/config';
import { manualQuota, nextScheduledRuns } from '@/lib/manual-runs';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Not signed in.' }, { status: 401 }) };
  const role = await getRole(supabase, user);
  if (role !== 'admin') return { error: NextResponse.json({ error: 'Live runs are restricted to the admin account.' }, { status: 403 }) };
  return { user };
}

async function loadState() {
  const db = createAdminClient();
  const now = new Date();
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [{ data: manual }, { data: live }, { data: latest }] = await Promise.all([
    db.from('manual_runs').select('created_at').gte('created_at', since),
    db.from('runs').select('id, status, progress_pct, progress_stage, started_at').eq('status', 'running').gte('started_at', new Date(now.getTime() - 90 * 60 * 1000).toISOString()).order('started_at', { ascending: false }).limit(1),
    db.from('runs').select('id, status, progress_pct, progress_stage, started_at, completed_at, error').order('started_at', { ascending: false }).limit(1),
  ]);
  const quota = manualQuota((manual ?? []).map((r) => new Date(r.created_at as string)), now, config.github.manualRunsPerWeek);
  return { quota, scheduled: nextScheduledRuns(now), live: live?.[0] ?? null, latest: latest?.[0] ?? null, now };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const s = await loadState();
  return NextResponse.json({
    quota: { ...s.quota, nextSlotAt: s.quota.nextSlotAt?.toISOString() ?? null },
    scheduled: s.scheduled.map((d) => d.toISOString()),
    live: s.live,
    latest: s.latest,
    dispatchConfigured: Boolean(config.github.dispatchToken),
  });
}

export async function POST() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  if (!config.github.dispatchToken) {
    return NextResponse.json({ error: 'The Run button is not connected yet: GITHUB_DISPATCH_TOKEN is missing in the server environment.' }, { status: 503 });
  }

  const state = await loadState();
  if (state.live) return NextResponse.json({ error: 'A run is already in progress.' }, { status: 409 });
  if (state.quota.remaining <= 0) {
    const when = state.quota.nextSlotAt ? ` Next slot opens ${state.quota.nextSlotAt.toISOString().slice(0, 16).replace('T', ' ')} UTC.` : '';
    return NextResponse.json({ error: `Manual runs are capped at ${state.quota.limit} per 7 days.${when}` }, { status: 429 });
  }

  const db = createAdminClient();
  const { data: row, error: insertError } = await db.from('manual_runs').insert({ requested_by: auth.user!.id }).select('id').single();
  if (insertError || !row) return NextResponse.json({ error: 'Could not record the run request.' }, { status: 500 });

  const res = await fetch(`https://api.github.com/repos/${config.github.repo}/actions/workflows/${config.github.workflow}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.github.dispatchToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: config.github.ref, inputs: { trigger: 'manual', manual_run_id: row.id } }),
  });

  if (!res.ok) {
    // a failed dispatch must not burn one of the two weekly slots
    await db.from('manual_runs').delete().eq('id', row.id);
    return NextResponse.json({ error: `GitHub refused the dispatch (${res.status}). Check GITHUB_DISPATCH_TOKEN.` }, { status: 502 });
  }

  return NextResponse.json({ ok: true, remaining: state.quota.remaining - 1 });
}
