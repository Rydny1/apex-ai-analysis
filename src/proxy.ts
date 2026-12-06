// Refreshes the Supabase session on every request and requires sign-in for every
// page except the public ones below. Multi-user: any signed-up account can use
// the app, and RLS (see the runs/matches/picks policies) already scopes every
// row to owner_id = auth.uid(), so one account never sees another's runs.
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { config as appConfig } from './lib/config';

const PUBLIC_PATHS = ['/', '/login', '/auth/callback', '/about', '/api/version'];

function isPublic(pathname: string): boolean {
  // '/' must match exactly - a prefix match would also whitelist every other
  // route, since every path starts with '/'.
  if (pathname === '/') return true;
  return PUBLIC_PATHS.slice(1).some((path) => pathname.startsWith(path));
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(appConfig.supabase.url, appConfig.supabase.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims checks the token locally when the project signs with asymmetric keys, instead of a round trip on every request.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  // Local preview only (see getRole in lib/auth-role.ts): never true on Vercel, where NODE_ENV is production.
  const devPreview = process.env.NODE_ENV === 'development' && process.env.APEX_DEV_ADMIN === '1';

  if (!isPublic(request.nextUrl.pathname) && !user && !devPreview) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    return NextResponse.redirect(loginUrl);
  }

  // Signed-in visitors go straight to the dashboard. The app's "Home" link adds ?site=1 to see the landing page.
  if (user && request.nextUrl.pathname === '/' && !request.nextUrl.searchParams.has('site')) {
    const dash = request.nextUrl.clone();
    dash.pathname = '/run';
    dash.search = '';
    return NextResponse.redirect(dash);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
