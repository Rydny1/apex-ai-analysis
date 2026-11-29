// POST /api/run - placeholder until phase 2.
//
// The v5 engine does not run inside a web request any more: it is a Node script
// (scripts/run-apex.ts) that GitHub Actions runs, with no 300s Vercel limit. Phase 2
// turns this route into the admin-only "Run now" trigger that checks the manual_runs
// cap (2 per rolling 7 days) and dispatches the GitHub workflow. Until then it
// answers honestly instead of starting the old v4 pipeline, which never produced a pick.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getRole } from '@/lib/auth-role';

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const role = await getRole(supabase, user);
  if (role !== 'admin') {
    return NextResponse.json({ error: 'Live runs are restricted to the admin account.' }, { status: 403 });
  }

  return NextResponse.json({ error: 'Runs now start from GitHub Actions (phase 2). For now run: npx tsx scripts/run-apex.ts --dry' }, { status: 501 });
}
