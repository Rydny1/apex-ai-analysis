import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';
import { getRole } from './auth-role';

// Run, results and ladder pages are admin only; everyone else sees the demo on /run.
export async function isAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return (await getRole(supabase, user)) === 'admin';
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect('/run');
}
