// Replay mode (CLAUDE.md rule 8): no paid test runs while building. With --fixtures the
// run script loads saved responses from tests/fixtures/ and every data fetcher answers from
// them instead of calling football-data.org, the-odds-api, Tavily, Gemini or Claude.
// The odds and Claude files are rebuilt from rows already in Supabase (scripts/make-fixtures.ts).
import fs from 'node:fs';
import path from 'node:path';

export interface ReplayData {
  capturedAt: string; // the "now" the saved fixtures were pulled at
  matches: Record<string, unknown[]>;
  tables: Record<string, unknown>;
  oddsEvents: Record<string, unknown[]>;
  claude: Record<string, unknown>;
}

let data: ReplayData | null = null;

export function enableReplay(dir = path.resolve(process.cwd(), 'tests/fixtures')): ReplayData {
  const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T;
  const fd = read<{ capturedAt: string; matches: Record<string, unknown[]>; tables: Record<string, unknown> }>('football-data.json');
  data = { capturedAt: fd.capturedAt, matches: fd.matches, tables: fd.tables, oddsEvents: read<{ events: Record<string, unknown[]> }>('odds.json').events, claude: read<Record<string, unknown>>('claude.json') };
  return data;
}

export const replayData = (): ReplayData | null => data;
export const replayOn = (): boolean => data !== null;
