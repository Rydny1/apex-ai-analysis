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
import { loadRunState } from '@/lib/run-state';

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

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  return NextResponse.json(await loadRunState());
}

export async function POST() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const state = await loadRunState();
  if (state.live || state.queued) return NextResponse.json({ error: state.live ? 'A run is already in progress.' : 'A run is already queued and will start within about 5 minutes.' }, { status: 409 });
  if (state.quota.remaining <= 0) {
    const when = state.quota.nextSlotAt ? ` Next slot opens ${state.quota.nextSlotAt.slice(0, 16).replace('T', ' ')} UTC.` : '';
    return NextResponse.json({ error: `Manual runs are capped at ${state.quota.limit} per 7 days.${when}` }, { status: 429 });
  }

  const db = createAdminClient();
  const { data: row, error: insertError } = await db.from('manual_runs').insert({ requested_by: auth.user!.id }).select('id').single();
  if (insertError || !row) return NextResponse.json({ error: 'Could not record the run request.' }, { status: 500 });

  // The check above and the insert are not atomic: two quick clicks could both pass it. Count again
  // now that this request is recorded; if it pushed the week over the cap, take it back out.
  const { count: afterCount } = await db.from('manual_runs').select('id', { count: 'exact', head: true }).gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
  if ((afterCount ?? 0) > config.github.manualRunsPerWeek) {
    await db.from('manual_runs').delete().eq('id', row.id);
    return NextResponse.json({ error: `Manual runs are capped at ${config.github.manualRunsPerWeek} per 7 days.` }, { status: 429 });
  }

  // Fast path: with a dispatch token the workflow starts at once. Without one (the default) the request
  // stays 'queued' and the manual-queue workflow claims it within about 5 minutes, using GitHub's own token.
  if (config.github.dispatchToken) {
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
    if (res.ok) {
      await db.from('manual_runs').update({ status: 'started', claimed_at: new Date().toISOString() }).eq('id', row.id);
      return NextResponse.json({ ok: true, queued: false, remaining: state.quota.remaining - 1 });
    }
    // a refused dispatch (bad token) is not an error for the user: the queue picks the request up instead
  }

  return NextResponse.json({ ok: true, queued: true, remaining: state.quota.remaining - 1 });
}
