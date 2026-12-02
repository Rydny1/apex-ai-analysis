// Sandbox guard (spec section 3.2). Import this FIRST in every backtest entry point.
//   1. Refuses to run if any API key or Supabase variable is in the environment.
//   2. Clears the rest of the environment, so the engine config reads blanks.
//   3. Switches the network off (fetch, http, https). The only script that may use the network is
//      backtest/download.ts, which does not import this file.
import http from 'node:http';
import https from 'node:https';
import { findForbiddenEnv } from './envguard';

const KEEP = new Set(['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'COMSPEC', 'PATHEXT', 'WINDIR', 'NODE_ENV', 'APPDATA', 'LOCALAPPDATA', 'USERNAME', 'OS']);

const bad = findForbiddenEnv(process.env);
if (bad.length > 0) {
  console.error(`BACKTEST REFUSED: these secrets are in the environment: ${bad.join(', ')}. Run it from a shell without them (spec section 3.2).`);
  process.exit(2);
}
for (const k of Object.keys(process.env)) if (!KEEP.has(k)) delete process.env[k];

const blocked = (): never => {
  throw new Error('Network is disabled inside the backtest (spec section 3.2).');
};
globalThis.fetch = blocked as unknown as typeof fetch;
(http as unknown as { request: unknown; get: unknown }).request = blocked;
(http as unknown as { request: unknown; get: unknown }).get = blocked;
(https as unknown as { request: unknown; get: unknown }).request = blocked;
(https as unknown as { request: unknown; get: unknown }).get = blocked;

export const SANDBOX_ACTIVE = true;
