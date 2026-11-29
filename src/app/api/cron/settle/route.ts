// Vercel Cron entry point - runs once a day, settling any picks whose match has
// finished. This is the one cron job the build brief explicitly allows ("a small
// settlement cron is allowed"); it is NOT the analysis trigger, which stays
// manual-only. Protected by a shared secret so only Vercel's own cron scheduler
// (or the owner, manually, with the secret) can invoke it.
import { NextResponse } from 'next/server';
import { settleFinishedLines } from '@/lib/engine/settle-lines';

export const maxDuration = 60;

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const secret = process.env.CRON_SECRET;
  // with no secret configured nothing may match ("Bearer undefined" must not pass)
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  // bulk settlement runs in GitHub Actions (settle.yml); this call only does a few fixtures so it fits the time limit
  const result = await settleFinishedLines({ maxFixtures: 6 });
  return NextResponse.json(result);
}
