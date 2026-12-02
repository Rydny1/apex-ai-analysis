import 'server-only';
import { createAdminClient } from './supabase/admin';
import { DEFAULT_BANKROLL, parseBankroll } from './bankroll';

// Admin-edited settings live in public.app_settings (key, value). Reads never throw: a missing
// table, a missing row or a bad value falls back to the default, so a page never breaks on it.
export async function getBankroll(): Promise<number> {
  try {
    const { data } = await createAdminClient().from('app_settings').select('value').eq('key', 'bankroll').maybeSingle();
    return parseBankroll(data?.value) ?? DEFAULT_BANKROLL;
  } catch {
    return DEFAULT_BANKROLL;
  }
}

export async function setBankroll(amount: number): Promise<{ ok: boolean; error?: string }> {
  const { error } = await createAdminClient().from('app_settings').upsert({ key: 'bankroll', value: String(amount), updated_at: new Date().toISOString() });
  return error ? { ok: false, error: 'Could not save the bankroll.' } : { ok: true };
}
