// Called once right after a successful sign-in or sign-up (see login/page.tsx).
// Creates the caller's profiles row, with role 'admin' only if their verified email matches
// ADMIN_EMAIL, otherwise 'guest'. The write uses the service role: the browser-facing roles have
// no INSERT or UPDATE on profiles (a user could otherwise grant themselves admin). An existing
// row is never changed here, so a stored role can only be edited in the database by the owner.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { config } from '@/lib/config';

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }

  const role = config.admin.email && user.email === config.admin.email ? 'admin' : 'guest';

  await createAdminClient().from('profiles').upsert({ id: user.id, role }, { onConflict: 'id', ignoreDuplicates: true });

  return NextResponse.json({ role });
}
