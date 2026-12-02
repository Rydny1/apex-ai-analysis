// ONE-TIME download of the Football-Data.co.uk CSV files (docs/BACKTEST_SPEC.md section 2).
// This is the only backtest script allowed to touch the network. It saves the raw bytes and a
// checksum list and refuses to run again once the files exist (never re-download during experiments).
// It does not parse or print anything about file contents, so the locked seasons stay unseen.
//
//   npx tsx backtest/download.ts
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LEAGUES = ['E0', 'E1', 'D1', 'I1', 'SP1', 'F1', 'N1', 'P1'];
// 2022/23 warm-up, 2023/24 + 2024/25 tuning, 2025/26 locked, 2026/27 so far (bonus). Nothing earlier.
const SEASONS = ['2223', '2324', '2425', '2526', '2627'];
const dir = path.join(__dirname, 'data', 'raw');
const sumFile = path.join(dir, 'CHECKSUMS.txt');

async function main() {
  if (existsSync(sumFile)) {
    console.log('CHECKSUMS.txt already exists: the data was downloaded once and is not downloaded again.');
    return;
  }
  mkdirSync(dir, { recursive: true });
  const lines: string[] = [];
  for (const season of SEASONS) {
    for (const league of LEAGUES) {
      const url = `https://football-data.co.uk/mmz4281/${season}/${league}.csv`;
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const name = `${season}_${league}.csv`;
      writeFileSync(path.join(dir, name), bytes);
      const sha = createHash('sha256').update(bytes).digest('hex');
      lines.push(`${sha}  ${name}  ${bytes.length} bytes  ${url}`);
      console.log(`saved ${name} (${bytes.length} bytes)`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  writeFileSync(sumFile, `# sha256, file, size, source. Downloaded ${new Date().toISOString()}\n${lines.join('\n')}\n`);
  console.log('done: ' + lines.length + ' files');
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
