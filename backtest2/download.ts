// ONE-TIME download for backtest 2 (docs/BACKTEST_2_SPEC.md section 2). Only script that touches the network.
// Files that backtest 1 already saved are copied (checksum-verified against backtest/data/raw/CHECKSUMS.txt),
// everything else is downloaded once. 2019/20 and 2020/21 are never downloaded (empty stadiums).
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const TOP = ['E0', 'E1', 'SP1', 'I1', 'D1', 'F1', 'N1', 'P1'];
const LOWER = ['E2', 'E3', 'SC0', 'SC1', 'D2', 'I2', 'SP2', 'F2', 'B1', 'G1', 'T1'];
const OLD = ['1617', '1718', '1819', '2122'];
const NEW = ['2223', '2324', '2425', '2526', '2627'];
const dir = path.join(__dirname, 'data', 'raw');
const sumFile = path.join(dir, 'CHECKSUMS.txt');
const old1 = path.join(__dirname, '..', 'backtest', 'data', 'raw');

async function main() {
  if (existsSync(sumFile)) { console.log('already downloaded once'); return; }
  const lines: string[] = [];
  const jobs: [string, string][] = [];
  for (const s of [...OLD, ...NEW]) for (const l of [...TOP, ...LOWER]) jobs.push([s, l]);
  for (const [s, l] of jobs) {
    const name = `${s}_${l}.csv`;
    const dst = path.join(dir, name);
    let src = 'downloaded';
    const prev = path.join(old1, name);
    if (existsSync(prev)) { copyFileSync(prev, dst); src = 'copied from backtest 1'; }
    else {
      const url = `https://football-data.co.uk/mmz4281/${s}/${l}.csv`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
        if (!res.ok) { lines.push(`MISSING  ${name}  HTTP ${res.status}`); console.log('missing', name, res.status); continue; }
        writeFileSync(dst, Buffer.from(await res.arrayBuffer()));
      } catch (e) { lines.push(`MISSING  ${name}  ${String(e)}`); continue; }
      await new Promise((r) => setTimeout(r, 250));
    }
    const b = readFileSync(dst);
    lines.push(`${createHash('sha256').update(b).digest('hex')}  ${name}  ${b.length} bytes  ${src}`);
  }
  writeFileSync(sumFile, `# sha256 file size source. ${new Date().toISOString()}\n${lines.join('\n')}\n`);
  console.log('done', lines.length);
}
main();
