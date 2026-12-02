// Pure helper (no side effects) so it can be unit tested. Used by sandbox.ts.
const FORBIDDEN = ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'TAVILY_API_KEY', 'ODDS_API_KEY'];

export function findForbiddenEnv(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter((k) => FORBIDDEN.includes(k) || /SUPABASE/i.test(k) || /SERVICE_KEY|RESEND_API_KEY|GITHUB_DISPATCH_TOKEN|FOOTBALL_DATA_ORG_KEY/i.test(k));
}
