// The v7 track record for pages that anyone may see (home) or that read often (dashboard, tracking).
// Cached for two minutes: a settled pick shows up within that, and a page open is one cache read
// instead of paging every settled line out of the database.
import 'server-only';
import { unstable_cache } from 'next/cache';
import { getSettledLines } from './run-data';
import { summariseV7, type V7Summary } from './v7-stats';

export interface PublicStats {
  summary: V7Summary;
  picksThisWeek: number;
}

export const getPublicStats = unstable_cache(
  async (): Promise<PublicStats> => {
    const rows = await getSettledLines();
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const picksThisWeek = rows.filter((r) => r.result !== null && r.kickoff && new Date(r.kickoff).getTime() >= weekAgo).length;
    return { summary: summariseV7(rows), picksThisWeek };
  },
  ['apex-v7-public-stats'],
  { revalidate: 120 },
);
