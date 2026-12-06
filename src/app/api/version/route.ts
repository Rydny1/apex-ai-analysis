// The id of the code that is live right now. Open pages compare it with the id they were built with
// (see UpdateWatcher) and reload themselves when a new version has been deployed.
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ id: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID ?? 'dev' }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
