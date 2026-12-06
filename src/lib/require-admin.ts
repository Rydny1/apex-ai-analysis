import 'server-only';
import { redirect } from 'next/navigation';
import { getCurrentRole } from './auth-user';

// Run, results and ladder pages are admin only; everyone else sees the demo on /run.
export async function isAdmin(): Promise<boolean> {
  return (await getCurrentRole()) === 'admin';
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect('/run');
}
