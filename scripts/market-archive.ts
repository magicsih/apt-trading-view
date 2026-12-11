import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { archiveSnapshot, publishedDigest, readObservation, readSnapshot, recordPublished, type ArchiveStore, type Observation } from '../src/lib/archive.ts';
import { maturePeriods, observationChanges } from '../src/lib/insights.ts';
import type { Snapshot } from '../src/lib/market.ts';
import { r2Archive } from '../src/lib/r2-archive.ts';
import { createSeoulClient, refreshMode, refreshSnapshot } from '../src/lib/seoul.ts';

const [, , command, digest, sourceSha] = process.argv;

async function weeklyComparison(store: ArchiveStore, current: Observation, snapshot: Snapshot) {
  const date = new Date(Date.parse(current.day) - 7 * 86_400_000).toISOString().slice(0, 10);
  const older = await readObservation(store, date);
  const changes = older && older.digest !== current.digest
    ? observationChanges((await readSnapshot(store, older)).snapshot, snapshot) : [];
  return { currentDay: current.day, previousDay: older?.day ?? null, changes };
}

function viewDigest(record: Observation, week: Awaited<ReturnType<typeof weeklyComparison>>) {
  const fields = [record.digest, maturePeriods(record.day).recent[2], Boolean(week.previousDay), week.changes];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

async function output(name: string, value: string) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

try {
  const store = r2Archive(process.env.CLOUDFLARE_ACCOUNT_ID ?? '', process.env.APT_R2_BUCKET ?? '', process.env.CLOUDFLARE_R2_API_TOKEN ?? '');
  if (command === 'published') {
    await recordPublished(store, digest, sourceSha);
  } else if (command === 'collect') {
    const date = new Date().toISOString();
    const mode = refreshMode(date, process.argv.includes('--full'));
    const last = await readObservation(store);
    const previous = last && mode === 'recent' ? (await readSnapshot(store, last)).snapshot : null;
    const response = await refreshSnapshot(createSeoulClient(process.env.APT_TRADE_PRICE_API_KEY ?? ''), previous, mode, date);
    const entry = await archiveSnapshot(store, response);
    const week = await weeklyComparison(store, entry, response);
    const needsPublish = (await publishedDigest(store)) !== viewDigest(entry, week);
    await output('publish', String(needsPublish));
    console.log(JSON.stringify({ checkedAt: entry.checkedAt, changed: entry.digest !== last?.digest, needsPublish }));
  } else if (command === 'download') {
    const current = await readObservation(store);
    if (!current) throw new Error('먼저 실거래 수집 워크플로를 실행해 주세요.');
    const latest = await readSnapshot(store, current);
    const week = await weeklyComparison(store, current, latest.snapshot);
    await mkdir('.data', { recursive: true });
    await writeFile('.data/market.json.gz', latest.data);
    await writeFile('.data/observations.json', JSON.stringify({
      snapshotCollectedAt: latest.snapshot.collectedAt, ...week,
    }));
    await output('digest', viewDigest(current, week));
  } else {
    throw new Error('실거래 보관 명령은 collect, download, published 중 하나여야 합니다.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : '실거래 보관 작업 실패');
  process.exitCode = 1;
}
