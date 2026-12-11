import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createSeoulClient, refreshSnapshot } from '../src/lib/seoul.ts';
import { seoulDay, type Snapshot } from '../src/lib/market.ts';

const path = resolve(process.env.APT_SNAPSHOT_PATH ?? '.data/market.json.gz');
const at = new Date().toISOString();
const today = seoulDay(at);
const isSunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
const mode = process.argv.includes('--full') || isSunday ? 'full' : 'recent';
try {
  let prior: Snapshot | null = null;
  if (mode === 'recent') {
    try {
      prior = JSON.parse(gunzipSync(await readFile(path)).toString('utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const snapshot = await refreshSnapshot(createSeoulClient(process.env.APT_TRADE_PRICE_API_KEY ?? ''), prior, mode, at);
  const temp = `${path}.${process.pid}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(temp, gzipSync(JSON.stringify(snapshot)));
  await rename(temp, path);
  const report = snapshot.partitions.reduce((sum, part) => ({
    records: sum.records + part.rows.length,
    cancelled: sum.cancelled + part.rows.filter((row) => row.cancelled).length,
    unmatched: sum.unmatched + part.unmatched,
  }), { records: 0, cancelled: 0, unmatched: 0 });
  console.log(JSON.stringify({ collectedAt: at, mode: prior ? mode : 'full', partitions: snapshot.partitions.length, ...report }));
} catch (error) {
  console.error(error instanceof Error ? error.message : '수집 실패');
  process.exitCode = 1;
}
