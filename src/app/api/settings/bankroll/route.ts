// Bankroll setting - admin only. GET returns the amount, POST { bankroll } saves it.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getRole } from '@/lib/auth-role';
import { parseBankroll } from '@/lib/bankroll';
import { getBankroll, setBankroll } from '@/lib/settings';

export const dynamic = 'force-dynamic';

async function guard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  if ((await getRole(supabase, user)) !== 'admin') return NextResponse.json({ error: 'Admin only.' }, { status: 403 });
  return null;
}

export async function GET() {
  const denied = await guard();
  if (denied) return denied;
  return NextResponse.json({ bankroll: await getBankroll() });
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { bankroll?: unknown } | null;
  const amount = parseBankroll(body?.bankroll);
  if (amount === null) return NextResponse.json({ error: 'Enter an amount above 0.' }, { status: 400 });
  const saved = await setBankroll(amount);
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: 500 });
  return NextResponse.json({ bankroll: amount });
}
