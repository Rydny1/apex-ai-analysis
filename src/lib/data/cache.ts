// Tiered-TTL cache, backed by the `api_cache` Supabase table rather than an
// in-memory Map, so it survives across runs (GitHub Actions starts a fresh
// process every time). Fail-soft by design: a cache read or write error is
// logged and treated as a miss, it never stops a run.
import { createAdminClient } from '../supabase/admin';

export const CACHE_TTL_SECONDS = {
  standingsAndResults: 60 * 60 * 24, // 24h - doesn't change intra-day
  lineupsAndOdds: 60 * 2, // 2 minutes - must stay close to live
  research: 60 * 60 * 12, // 12h per match
  baselines: 60 * 60 * 24 * 7, // league baselines, a week
} as const;

export async function getCached<T>(cacheKey: string): Promise<T | null> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('api_cache')
      .select('payload, fetched_at, ttl_seconds')
      .eq('cache_key', cacheKey)
      .maybeSingle();

    if (error || !data) return null;

    const ageSeconds = (Date.now() - new Date(data.fetched_at).getTime()) / 1000;
    if (ageSeconds > data.ttl_seconds) return null; // expired - treat as a miss

    return data.payload as T;
  } catch (error) {
    console.warn(`[cache] read failed for ${cacheKey}:`, error instanceof Error ? error.message : error);
    return null;
  }
}

export async function setCached<T>(cacheKey: string, payload: T, ttlSeconds: number): Promise<void> {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from('api_cache').upsert({
      cache_key: cacheKey,
      payload: payload as object,
      fetched_at: new Date().toISOString(),
      ttl_seconds: ttlSeconds,
    });
    if (error) console.warn(`[cache] write failed for ${cacheKey}: ${error.message}`);
  } catch (error) {
    console.warn(`[cache] write failed for ${cacheKey}:`, error instanceof Error ? error.message : error);
  }
}

// Fetch-through helper: return the cached value if it's still fresh, otherwise
// call `fetchFn`, cache the result, and return that.
export async function cached<T>(cacheKey: string, ttlSeconds: number, fetchFn: () => Promise<T>): Promise<T> {
  const existing = await getCached<T>(cacheKey);
  if (existing !== null) return existing;

  const fresh = await fetchFn();
  await setCached(cacheKey, fresh, ttlSeconds);
  return fresh;
}
