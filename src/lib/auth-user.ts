// Who is asking, once per request. getClaims checks the sign-in token locally (no round trip to
// Supabase Auth) when the project uses asymmetric keys, and falls back to a check with the server
// when it does not. Wrapped in React cache so a page and its helpers share one answer.
import 'server-only';
import { cache } from 'react';
import { createClient } from './supabase/server';
import { getRole, type Role } from './auth-role';

export interface AuthUser {
  id: string;
  email?: string;
}

export const getAuthUser = cache(async (): Promise<AuthUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  return claims?.sub ? { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : undefined } : null;
});

export const getCurrentRole = cache(async (): Promise<Role> => {
  const supabase = await createClient();
  return getRole(supabase, await getAuthUser());
});
